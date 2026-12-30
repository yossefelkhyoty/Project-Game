import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_PROJECTS_PER_USER } from "@mashro3/shared";
import { DatabaseService } from "./services/DatabaseService";
import { ProjectService } from "./services/ProjectService";
import { StoreState } from "./rooms/StoreSchemas";

describe("ProjectService auth, 3-project limit & invite co-op routing", () => {
  it("supports guest login, enforces MAX_PROJECTS_PER_USER=3, and frees slot on delete", async () => {
    const svc = new ProjectService(new DatabaseService({ memoryOnlyForTests: true }));
    const session = await svc.loginGuest("يوسف تيست", "ops");
    assert.ok(session.token);
    assert.equal(session.profile.displayName, "يوسف تيست");
    assert.equal(session.profile.selectedSkin, "ops");

    const createdIds: string[] = [];
    for (let i = 1; i <= MAX_PROJECTS_PER_USER; i++) {
      const p = await svc.createProject({
        userId: session.profile.userId,
        shopName: `ماركت تجربة ${i}`,
        role: "manager",
      });
      assert.equal(p.inviteCode.length, 6);
      createdIds.push(p.id);
    }

    assert.equal((await svc.getProjectsForUser(session.profile.userId)).length, 3);
    await assert.rejects(
      () =>
        svc.createProject({
          userId: session.profile.userId,
          shopName: "مشروع رابع ممنوع",
          role: "manager",
        }),
      /MAX_PROJECTS_REACHED/,
    );

    // Deleting 1 frees the slot so a new project can be created
    await svc.deleteProject(createdIds[0], session.profile.userId);
    assert.equal((await svc.getProjectsForUser(session.profile.userId)).length, 2);

    const replacement = await svc.createProject({
      userId: session.profile.userId,
      shopName: "مشروع بديل",
      role: "finance",
    });
    createdIds.push(replacement.id);
    assert.equal((await svc.getProjectsForUser(session.profile.userId)).length, 3);

    // Cleanup created test projects
    for (const id of createdIds) {
      try {
        await svc.deleteProject(id, session.profile.userId);
      } catch {
        // already deleted
      }
    }
  });

  it("joins a friend's project by 6-char invite code and rejects a 5th player", async () => {
    const svc = new ProjectService(new DatabaseService({ memoryOnlyForTests: true }));
    const owner = await svc.loginGuest("المالك", "manager");
    const proj = await svc.createProject({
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
      const joined = await svc.joinProjectByCode({
        userId: friends[i].profile.userId,
        inviteCode: proj.inviteCode.toLowerCase(),
        role: roles[i],
      });
      assert.equal(joined.id, proj.id);
      assert.equal(joined.groupId, proj.groupId);
    }

    await assert.rejects(
      () =>
        svc.joinProjectByCode({
          userId: friends[3].profile.userId,
          inviteCode: proj.inviteCode,
          role: "ops",
        }),
      /PROJECT_FULL/,
    );

    await svc.deleteProject(proj.id, owner.profile.userId);
  });

  it("links guest profile to email and validates password login", async () => {
    const svc = new ProjectService(new DatabaseService({ memoryOnlyForTests: true }));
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

  it("resets password via a one-time email token and invalidates the old password", async () => {
    const db = new DatabaseService({ memoryOnlyForTests: true });
    const svc = new ProjectService(db);
    const email = "reset.user@example.com";
    const session = await svc.loginWithEmail({
      email,
      password: "oldpass1",
      mode: "register",
      displayName: "مستخدم",
      selectedSkin: "manager",
    });

    // Unknown email gets the same generic answer without a reset URL (no enumeration)
    const unknown = await svc.requestPasswordReset("nobody@example.com");
    assert.equal(unknown.ok, true);
    assert.equal(unknown.devResetUrl, undefined);

    const req = await svc.requestPasswordReset(email.toUpperCase());
    assert.equal(req.ok, true);
    assert.ok(req.devResetUrl);
    const token = new URL(req.devResetUrl!).searchParams.get("reset_token");
    assert.ok(token);

    await assert.rejects(() => svc.resetPasswordWithToken(token!, "123"), /4 حروف/);
    await assert.rejects(
      () => svc.resetPasswordWithToken(`${token}x`, "newpass1"),
      /غير صالح/,
    );

    const result = await svc.resetPasswordWithToken(token!, "newpass1");
    assert.equal(result.ok, true);
    assert.equal(result.email, email);

    await assert.rejects(
      () => svc.loginWithEmail({ email, password: "oldpass1", mode: "login" }),
      /كلمة المرور غير صحيحة/,
    );
    const relog = await svc.loginWithEmail({ email, password: "newpass1", mode: "login" });
    assert.equal(relog.profile.userId, session.profile.userId);

    // Link is single-use: reusing it after the password changed is rejected
    await assert.rejects(
      () => svc.resetPasswordWithToken(token!, "another1"),
      /مستخدم بالفعل|غير صالح/,
    );
  });

  it("keeps city owner on lot_A and locks competitive rivals to their chosen lot across disconnects", async () => {
    const svc = new ProjectService(new DatabaseService({ memoryOnlyForTests: true }));
    const owner = await svc.loginGuest("المالك المركزي", "manager");
    const rival = await svc.loginGuest("المنافس", "abdelaty");

    const hostProj = await svc.createProject({
      userId: owner.profile.userId,
      shopName: "سوبر ماركت المركز",
      role: "manager",
    });
    const rivalProj = await svc.createProject({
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
    const dir = await svc.getCityRoomDirectorySnapshot(hostProj.inviteCode);
    assert.ok(dir);
    assert.equal(dir.stores.find((s) => s.lotId === "lot_A")?.projectId, hostProj.id);
    assert.equal(dir.stores.find((s) => s.lotId === "lot_C")?.projectId, rivalProj.id);
    assert.deepEqual(dir.availableLots, ["lot_B", "lot_D"]);

    // Rival's saved project summary remembers cityRoomKey & lotId
    const rivalList = await svc.getProjectsForUser(rival.profile.userId);
    const savedRival = rivalList.find((p) => p.id === rivalProj.id);
    assert.equal(savedRival?.cityRoomKey, hostProj.inviteCode);
    assert.equal(savedRival?.lotId, "lot_C");
    assert.equal(savedRival?.joinMode, "competitive");

    await svc.deleteProject(rivalProj.id, rival.profile.userId);
    await svc.deleteProject(hostProj.id, owner.profile.userId);
  });

  it("DatabaseService persists players, friends, projects, furniture & leaderboard cleanly", async () => {
    const db = new DatabaseService({ memoryOnlyForTests: true });
    const p1 = await db.upsertPlayer({ displayName: "حازم", selectedSkin: "mr_hazem" });
    const p2 = await db.upsertPlayer({ displayName: "عبدالعاطي", selectedSkin: "abdelaty" });

    assert.ok(p1.friendCode);
    const foundByCode = await db.getPlayerByCode(p2.friendCode!);
    assert.equal(foundByCode?.userId, p2.userId);

    const req = await db.addFriend(p1.userId, p2.friendCode!);
    assert.equal(req.status, "pending_out");
    await db.acceptFriend(p2.userId, p1.userId);
    const p1Friends = await db.getFriends(p1.userId);
    assert.equal(p1Friends.find((f) => f.userId === p2.userId)?.status, "accepted");

    const created = await db.createProject(p1.userId, "سوبر ماركت الداتا", "DB1234", {
      role: "manager",
      lotId: "lot_A",
      joinMode: "coop",
    });
    const list = await db.listPlayerProjects(p1.userId);
    assert.equal(list.length, 1);
    assert.equal(list[0].id, created.id);

    const st = new StoreState();
    st.projectId = created.id;
    st.groupId = created.id;
    st.shopName = "سوبر ماركت الداتا";
    st.cash = 8750;
    st.xp = 650;
    st.meta.ownerId = p1.userId;
    await db.saveProjectState(st, { immediate: true });

    const reloaded = await db.loadProjectState(created.id);
    assert.ok(reloaded);
    assert.equal(reloaded.groupCash, 8750);
    assert.equal(reloaded.shopXp, 650);

    const lb = await db.getGlobalLeaderboard("cash", 10, p1.userId);
    assert.ok(lb.some((e) => e.projectId === created.id && e.groupCash === 8750 && e.isMine));

    await db.deleteProject(created.id, p1.userId);
    assert.equal((await db.listPlayerProjects(p1.userId)).length, 0);
  });

  it("restores guest session by guestPlayerId after restart and migrates guest projects on email login", async () => {
    const db = new DatabaseService({ memoryOnlyForTests: true });
    const svc1 = new ProjectService(db);
    const guest = await svc1.loginGuest("زائر مستمر", "abdelaty");
    const guestProj = await svc1.createProject({
      userId: guest.profile.userId,
      shopName: "ماركت الزائر",
      role: "manager",
    });

    // Simulate server restart (fresh ProjectService with empty RAM token map, sharing DB)
    const svc2 = new ProjectService(db);
    const restored = await svc2.getSessionByToken("stale-token", guest.profile.userId);
    assert.ok(restored);
    assert.equal(restored.profile.userId, guest.profile.userId);
    assert.equal(restored.projects.length, 1);
    assert.equal(restored.projects[0].id, guestProj.id);

    // Register / link email with guestUserId preserves project seamlessly
    const accountEmail = `guest_upgrade_${Date.now()}@mashro3.test`;
    const upgraded = await svc2.loginWithEmail({
      email: accountEmail,
      password: "secret123",
      mode: "register",
      guestUserId: guest.profile.userId,
    });
    assert.equal(upgraded.profile.isGuest, false);
    assert.equal(upgraded.projects.length, 1);
    assert.equal(upgraded.projects[0].id, guestProj.id);

    // Simulate another server restart and verify HMAC token auto-restores the email account directly
    const svc3 = new ProjectService(db);
    const restoredEmail = await svc3.getSessionByToken(upgraded.token);
    assert.ok(restoredEmail);
    assert.equal(restoredEmail.profile.userId, upgraded.profile.userId);
    assert.equal(restoredEmail.profile.isGuest, false);
    assert.equal(restoredEmail.projects.length, 1);
  });

  it("frees team seats via leave and owner kick, and suggests open teams when full", async () => {
    const db = new DatabaseService({ memoryOnlyForTests: true });
    const svc = new ProjectService(db);
    const host = await svc.loginGuest("مالك الفريق", "manager");
    const hostProj = await svc.createProject({
      userId: host.profile.userId,
      shopName: "ماركت المالك",
      role: "manager",
    });
    const rival = await svc.loginGuest("جار الفريق", "ops");
    const rivalProj = await svc.createProject({
      userId: rival.profile.userId,
      shopName: "ماركت الجيران",
      role: "manager",
    });
    svc.bindProjectToCityLot({
      cityRoomKey: hostProj.inviteCode,
      lotId: "lot_A",
      projectId: hostProj.id,
      groupId: hostProj.groupId,
      ownerId: host.profile.userId,
      ownerName: host.profile.displayName,
      shopName: hostProj.shopName,
    });
    svc.bindProjectToCityLot({
      cityRoomKey: hostProj.inviteCode,
      lotId: "lot_B",
      projectId: rivalProj.id,
      groupId: rivalProj.groupId,
      ownerId: rival.profile.userId,
      ownerName: rival.profile.displayName,
      shopName: rivalProj.shopName,
    });

    // Owner + 3 friends fill the host team (owner counts as one of the 4)
    const friends = await Promise.all([1, 2, 3, 4].map((i) => svc.loginGuest(`صديق ${i}`, "ops")));
    for (let i = 0; i < 3; i++) {
      await svc.joinProjectByCode({
        userId: friends[i].profile.userId,
        inviteCode: hostProj.inviteCode,
        role: "ops",
      });
    }

    // 4th friend hits the full team -> PROJECT_FULL plus the open rival team in the same city
    await assert.rejects(
      () =>
        svc.joinProjectByCode({
          userId: friends[3].profile.userId,
          inviteCode: hostProj.inviteCode,
          role: "ops",
        }),
      (err: Error & {
        code?: string;
        alternatives?: Array<{ inviteCode: string; memberCount: number; freeSlots: number }>;
      }) => {
        assert.equal(err.code, "PROJECT_FULL");
        assert.match(err.message, /PROJECT_FULL/);
        const alt = err.alternatives?.find((a) => a.inviteCode === rivalProj.inviteCode);
        assert.ok(alt);
        assert.equal(alt.memberCount, 1);
        assert.equal(alt.freeSlots, 3);
        assert.equal(err.alternatives?.some((a) => a.inviteCode === hostProj.inviteCode), false);
        return true;
      },
    );

    // A member leaves -> seat is free -> 4th friend joins
    await svc.leaveProject(hostProj.id, friends[0].profile.userId);
    const joined = await svc.joinProjectByCode({
      userId: friends[3].profile.userId,
      inviteCode: hostProj.inviteCode,
      role: "ops",
    });
    assert.equal(joined.members.length, 4);

    // Owner kicks a member -> the player who left earlier can rejoin the free seat
    await svc.kickProjectMember(hostProj.id, host.profile.userId, friends[1].profile.userId);
    const rejoined = await svc.joinProjectByCode({
      userId: friends[0].profile.userId,
      inviteCode: hostProj.inviteCode,
      role: "ops",
    });
    assert.ok(rejoined.members.some((m) => m.userId === friends[0].profile.userId));

    // Owner can't kick themselves or leave their own project; non-owners can't kick
    await assert.rejects(
      () => svc.kickProjectMember(hostProj.id, host.profile.userId, host.profile.userId),
      /طرد نفسه/,
    );
    await assert.rejects(
      () => svc.kickProjectMember(hostProj.id, friends[2].profile.userId, host.profile.userId),
      /فقط مالك المشروع/,
    );
    await assert.rejects(() => svc.leaveProject(hostProj.id, host.profile.userId), /OWNER_CANNOT_LEAVE/);

    await svc.deleteProject(hostProj.id, host.profile.userId);
    await svc.deleteProject(rivalProj.id, rival.profile.userId);
  });

  it("still counts a legacy owner row toward the 4-player cap", async () => {
    const db = new DatabaseService({ memoryOnlyForTests: true });
    const svc = new ProjectService(db);
    const owner = await svc.loginGuest("مالك قديم", "manager");
    const proj = await svc.createProject({
      userId: owner.profile.userId,
      shopName: "ماركت قديم",
      role: "manager",
    });
    // Simulate legacy data where the owner has no project_members row
    const memMembers = (db as unknown as { memMembers: Map<string, Array<{ player_id: string }>> }).memMembers;
    memMembers.set(proj.id, []);
    const friends = await Promise.all([1, 2, 3, 4].map((i) => svc.loginGuest(`عضو ${i}`, "ops")));
    for (let i = 0; i < 3; i++) {
      await svc.joinProjectByCode({
        userId: friends[i].profile.userId,
        inviteCode: proj.inviteCode,
        role: "ops",
      });
    }
    await assert.rejects(
      () =>
        svc.joinProjectByCode({
          userId: friends[3].profile.userId,
          inviteCode: proj.inviteCode,
          role: "ops",
        }),
      /PROJECT_FULL/,
    );
    await svc.deleteProject(proj.id, owner.profile.userId);
  });

  it("reports live room presence (not persisted member rows) as city-rooms playerCount", async () => {
    const db = new DatabaseService({ memoryOnlyForTests: true });
    const svc = new ProjectService(db);
    const owner = await svc.loginGuest("مالك الغرفة", "manager");
    const proj = await svc.createProject({
      userId: owner.profile.userId,
      shopName: "ماركت الحي",
      role: "manager",
    });
    svc.bindProjectToCityLot({
      cityRoomKey: proj.inviteCode,
      lotId: "lot_A",
      projectId: proj.id,
      groupId: proj.groupId,
      ownerId: owner.profile.userId,
      ownerName: owner.profile.displayName,
      shopName: proj.shopName,
    });
    const friends = await Promise.all([1, 2, 3].map((i) => svc.loginGuest(`شريك ${i}`, "ops")));
    for (const f of friends) {
      await svc.joinProjectByCode({
        userId: f.profile.userId,
        inviteCode: proj.inviteCode,
        role: "ops",
      });
    }

    // 4 member rows exist, but nobody is connected in the city room
    let dir = await svc.getCityRoomDirectorySnapshot(proj.inviteCode);
    assert.equal(dir?.stores.find((s) => s.lotId === "lot_A")?.playerCount, 0);
    assert.equal((await svc.getProjectsForUser(owner.profile.userId))[0].members.length, 4);

    // 2 players join the room -> live count 2/4
    svc.recordPresence(owner.profile.userId, {
      online: true,
      inRoom: true,
      inviteCode: proj.inviteCode,
      cityRoomKey: proj.inviteCode,
    });
    svc.recordPresence(friends[0].profile.userId, {
      online: true,
      inRoom: true,
      inviteCode: proj.inviteCode,
      cityRoomKey: proj.inviteCode,
    });
    dir = await svc.getCityRoomDirectorySnapshot(proj.inviteCode);
    assert.equal(dir?.stores.find((s) => s.lotId === "lot_A")?.playerCount, 2);

    // Leaving the room drops live count without touching member rows
    svc.recordPresence(friends[0].profile.userId, { online: false, inRoom: false });
    dir = await svc.getCityRoomDirectorySnapshot(proj.inviteCode);
    assert.equal(dir?.stores.find((s) => s.lotId === "lot_A")?.playerCount, 1);

    await svc.deleteProject(proj.id, owner.profile.userId);
  });

  it("auto-numbers anonymous guests sequentially as Guest 1, Guest 2", async () => {
    const db = new DatabaseService({ memoryOnlyForTests: true });
    const svc = new ProjectService(db);
    const g1 = await svc.loginGuest(undefined, "mr_hazem");
    const g2 = await svc.loginGuest("", "abdelaty");
    assert.equal(g1.profile.displayName, "Guest 1");
    assert.equal(g2.profile.displayName, "Guest 2");
    assert.equal(g1.profile.isGuest, true);
  });
});
