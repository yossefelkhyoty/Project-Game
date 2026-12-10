import { Client, Room } from "colyseus.js";
import type { BusinessType, RoleId } from "@mashro3/shared/types";

const SERVER_URL =
  import.meta.env.VITE_SERVER_URL ||
  `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.hostname}:2567`;

export interface GroupInfo {
  id: string;
  name: string;
  inviteCode: string;
  cash: number;
  debt: number;
  reputation: number;
  hype: number;
  xp: number;
  chapter: number;
  shiftsCompleted: number;
  stock: number;
  stockQuality: number;
  cleanliness: number;
  priceMultiplier: number;
  staffCount: number;
  cameraInstalled: boolean;
}

class NetworkClient {
  private client = new Client(SERVER_URL);
  public streetRoom?: Room;
  public shopRoom?: Room;
  public group?: GroupInfo;
  public playerName = "يوسف";
  public role: RoleId = "manager";

  private async withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
    let lastErr: unknown;
    for (let i = 0; i < attempts; i++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        if (i < attempts - 1) {
          await new Promise((r) => setTimeout(r, 450 * (i + 1)));
        }
      }
    }
    throw lastErr;
  }

  async connectStreet(opts: {
    playerName: string;
    role: RoleId;
    inviteCode?: string;
    createGroupName?: string;
  }): Promise<Room> {
    this.playerName = opts.playerName;
    this.role = opts.role;
    if (this.streetRoom) {
      await this.streetRoom.leave();
    }
    this.streetRoom = await this.withRetry(() => this.client.joinOrCreate("street", opts));
    return this.streetRoom;
  }

  async connectShop(groupId: string, plotId?: string): Promise<Room> {
    if (this.shopRoom) {
      await this.shopRoom.leave();
    }
    this.shopRoom = await this.withRetry(() =>
      this.client.joinOrCreate("shop", {
        groupId,
        plotId,
        playerName: this.playerName,
        role: this.role,
      }),
    );
    return this.shopRoom;
  }

  async leaveShop() {
    if (this.shopRoom) {
      await this.shopRoom.leave();
      this.shopRoom = undefined;
    }
  }

  sendMove(x: number, y: number) {
    this.streetRoom?.send("move", { x, y });
  }

  sendRole(role: RoleId) {
    this.role = role;
    this.streetRoom?.send("set_role", { role });
  }

  sendChat(text: string) {
    this.streetRoom?.send("chat", { text });
  }

  rentPlot(plotId: string, businessType: Exclude<BusinessType, "empty">, shopName?: string) {
    this.streetRoom?.send("rent_plot", { plotId, businessType, shopName });
  }

  visitReview(plotId: string, rating: number) {
    this.streetRoom?.send("visit_review", { plotId, rating });
  }

  syncPlots() {
    this.streetRoom?.send("sync_plots");
  }
}

export const net = new NetworkClient();
