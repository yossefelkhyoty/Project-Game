import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_PROJECTS_PER_USER } from "@mashro3/shared";
import { ProjectService } from "./services/ProjectService";

describe("ProjectService auth, 3-project limit & invite co-op routing", () => {
  it("supports guest login, enforces MAX_PROJECTS_PER_USER=3, and frees slot on delete", async () => {
    const svc = new ProjectService();
    const session = await svc.loginGuest("يوسف تيست", "ops");
    assert.ok(session.token);
    assert.equal(session.profile.displayName, "يوسف تيست");
    assert.equal(session.profile.selectedSkin, "ops");

    const createdIds: string[] = [];
    for (let i = 1; i <= MAX_PROJECTS_PER_USER; i++) {
      const p = svc.createProject({
        userId: session.profile.userId,
        shopName: `ماركت تجربة ${i}`,
        role: "manager",
      });
      assert.equal(p.inviteCode.length, 6);
      createdIds.push(p.id);
    }

    assert.equal(svc.getProjectsForUser(session.profile.userId).length, 3);
    assert.throws(
      () =>
        svc.createProject({
          userId: session.profile.userId,
          shopName: "مشروع رابع ممنوع",
          role: "manager",
        }),
      /MAX_PROJECTS_REACHED/,
    );

    // Deleting 1 frees the slot so a new project can be created
    svc.deleteProject(createdIds[0], session.profile.userId);
    assert.equal(svc.getProjectsForUser(session.profile.userId).length, 2);

    const replacement = svc.createProject({
      userId: session.profile.userId,
      shopName: "مشروع بديل",
      role: "finance",
    });
    createdIds.push(replacement.id);
    assert.equal(svc.getProjectsForUser(session.profile.userId).length, 3);

    // Cleanup created test projects
    for (const id of createdIds) {
      try {
        svc.deleteProject(id, session.profile.userId);
      } catch {
        // already deleted
      }
    }
  });

  it("joins a friend's project by 6-char invite code and rejects a 5th player", async () => {
    const svc = new ProjectService();
    const owner = await svc.loginGuest("المالك", "manager");
    const proj = svc.createProject({
      userId: owner.profile.userId,
      shopName: "سوبر ماركت الصحاب",
      role: "manager",
    });

    const friends = await Promise.all([
      svc.loginGuest("صديق 1", "marketing"),
      svc.loginGuest("صديق 2", "ops"),
      svc.loginGuest("صديق 3", "finance"),
      svc.loginGuest("صديق 4", "cake_cap"),
    ]);

    const roles = ["marketing", "ops", "finance"] as const;
    for (let i = 0; i < 3; i++) {
      const joined = svc.joinProjectByCode({
        userId: friends[i].profile.userId,
        inviteCode: proj.inviteCode.toLowerCase(),
        role: roles[i],
      });
      assert.equal(joined.id, proj.id);
      assert.equal(joined.groupId, proj.groupId);
    }

    assert.throws(
      () =>
        svc.joinProjectByCode({
          userId: friends[3].profile.userId,
          inviteCode: proj.inviteCode,
          role: "ops",
        }),
      /PROJECT_FULL/,
    );

    svc.deleteProject(proj.id, owner.profile.userId);
  });

  it("links guest profile to email and validates password login", async () => {
    const svc = new ProjectService();
    const guest = await svc.loginGuest("كريم", "drink_cap");
    const uniqueEmail = `test_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@mashro3.test`;
    const linked = await svc.linkGuestAccount(guest.profile.userId, uniqueEmail, "pass1234");
    assert.equal(linked.isGuest, false);
    assert.equal(linked.email, uniqueEmail);

    const loggedIn = await svc.loginWithEmail({
      email: uniqueEmail,
      password: "pass1234",
      mode: "login",
    });
    assert.equal(loggedIn.profile.userId, guest.profile.userId);
  });

  it("keeps city owner on lot_A and locks competitive rivals to their chosen lot across disconnects", async () => {
    const svc = new ProjectService();
    const owner = await svc.loginGuest("المالك المركزي", "manager");
    const rival = await svc.loginGuest("المنافس", "abdelaty");

    const hostProj = svc.createProject({
      userId: owner.profile.userId,
      shopName: "سوبر ماركت المركز",
      role: "manager",
    });
    const rivalProj = svc.createProject({
      userId: rival.profile.userId,
      shopName: "سوبر ماركت المنافس",
      role: "manager",
    });

    // Host stays on lot_A; rival chooses lot_C
    const hostLot = svc.bindProjectToCityLot({
      cityRoomKey: hostProj.inviteCode,
      lotId: "lot_A",
      projectId: hostProj.id,
      groupId: hostProj.groupId,
      ownerId: owner.profile.userId,
      ownerName: owner.profile.displayName,
      shopName: hostProj.shopName,
    });
    assert.equal(hostLot, "lot_A");

    const rivalLot1 = svc.bindProjectToCityLot({
      cityRoomKey: hostProj.inviteCode,
      lotId: "lot_C",
      projectId: rivalProj.id,
      groupId: rivalProj.groupId,
      ownerId: rival.profile.userId,
      ownerName: rival.profile.displayName,
      shopName: rivalProj.shopName,
    });
    assert.equal(rivalLot1, "lot_C");

    // Rejoining with another preferred lot (lot_B) still keeps the rival permanently locked on lot_C
    const rivalLotReconnect = svc.bindProjectToCityLot({
      cityRoomKey: hostProj.inviteCode,
      lotId: "lot_B",
      projectId: rivalProj.id,
      groupId: rivalProj.groupId,
      ownerId: rival.profile.userId,
      ownerName: rival.profile.displayName,
      shopName: rivalProj.shopName,
    });
    assert.equal(rivalLotReconnect, "lot_C");

    // Resolving city host returns lot_A owner even if rival connects first
    const resolvedHost = svc.resolveCityHostProject(hostProj.inviteCode, rivalProj.id, rivalProj.groupId);
    assert.equal(resolvedHost.projectId, hostProj.id);

    // Directory snapshot includes host (lot_A) + rival (lot_C) and lists lot_B & lot_D as free
    const dir = svc.getCityRoomDirectorySnapshot(hostProj.inviteCode);
    assert.ok(dir);
    assert.equal(dir.stores.find((s) => s.lotId === "lot_A")?.projectId, hostProj.id);
    assert.equal(dir.stores.find((s) => s.lotId === "lot_C")?.projectId, rivalProj.id);
    assert.deepEqual(dir.availableLots, ["lot_B", "lot_D"]);

    // Rival's saved project summary remembers cityRoomKey & lotId
    const rivalList = svc.getProjectsForUser(rival.profile.userId);
    const savedRival = rivalList.find((p) => p.id === rivalProj.id);
    assert.equal(savedRival?.cityRoomKey, hostProj.inviteCode);
    assert.equal(savedRival?.lotId, "lot_C");
    assert.equal(savedRival?.joinMode, "competitive");

    svc.deleteProject(rivalProj.id, rival.profile.userId);
    svc.deleteProject(hostProj.id, owner.profile.userId);
  });
});
