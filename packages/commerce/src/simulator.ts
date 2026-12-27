import { EventEmitter } from "node:events";
import type { PrismaClient } from "@twiggy/database";
import type { OrderStatus } from "@twiggy/shared";
import type { CommerceConfig } from "./config.js";

export interface OrderUpdateEvent {
  orderId: string;
  userId: string;
  status: OrderStatus;
  note: string;
  timestamp: string;
}

const SIMULATOR_FLOW: { status: OrderStatus; note: string }[] = [
  { status: "ACCEPTED", note: "Restaurant accepted your order." },
  { status: "PREPARING", note: "Chef is preparing your freshly cooked meal." },
  { status: "OUT_FOR_DELIVERY", note: "Delivery partner picked up your order and is on the way." },
  { status: "DELIVERED", note: "Order delivered. Enjoy your meal!" },
];

export class OrderLifecycleSimulator extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: CommerceConfig,
  ) {
    super();
    this.setMaxListeners(200);
  }

  private getDelaySecondsForStep(stepIndex: number): number | null {
    if (stepIndex === 0) return this.config.simulatorAcceptedSeconds;
    if (stepIndex === 1) return this.config.simulatorPreparingSeconds;
    if (stepIndex === 2) return this.config.simulatorOutForDeliverySeconds;
    if (stepIndex === 3) return this.config.simulatorDeliveredSeconds;
    return null;
  }

  public emitOrderUpdate(event: OrderUpdateEvent): void {
    this.emit(`order:${event.orderId}`, event);
    this.emit("order:any", event);
  }

  public start(): void {
    if (!this.config.simulatorEnabled || this.timer) {
      return;
    }
    this.timer = setInterval(() => {
      void this.tick();
    }, 2000);
    if (this.timer.unref) {
      this.timer.unref();
    }
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async tick(now: Date = new Date()): Promise<number> {
    if (this.isTicking) {
      return 0;
    }
    this.isTicking = true;
    let progressed = 0;
    try {
      const dueOrders = await this.prisma.order.findMany({
        where: {
          status: { in: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"] },
          nextStatusAt: { lte: now },
        },
        take: 50,
      });

      for (const order of dueOrders) {
        const nextStep = SIMULATOR_FLOW[order.simulatorStep];
        if (!nextStep) {
          await this.prisma.order.update({
            where: { id: order.id },
            data: { nextStatusAt: null },
          });
          continue;
        }
        const nextStepIndex = order.simulatorStep + 1;
        const nextOffsetSeconds = this.getDelaySecondsForStep(nextStepIndex);
        const currentOffsetSeconds = this.getDelaySecondsForStep(order.simulatorStep) ?? 0;
        const nextDeltaSeconds =
          nextOffsetSeconds !== null ? Math.max(1, nextOffsetSeconds - currentOffsetSeconds) : null;
        const nextStatusAt =
          nextDeltaSeconds !== null
            ? new Date(now.getTime() + nextDeltaSeconds * 1000)
            : null;

        const transitioned = await this.prisma.$transaction(async (tx) => {
          const updated = await tx.order.updateMany({
            where: {
              id: order.id,
              status: order.status,
              simulatorStep: order.simulatorStep,
            },
            data: {
              status: nextStep.status,
              simulatorStep: nextStepIndex,
              nextStatusAt,
            },
          });
          if (updated.count === 1) {
            await tx.orderStatusHistory.create({
              data: {
                orderId: order.id,
                status: nextStep.status,
                note: nextStep.note,
              },
            });
            return true;
          }
          return false;
        });

        if (transitioned) {
          progressed += 1;
          this.emitOrderUpdate({
            orderId: order.id,
            userId: order.userId,
            status: nextStep.status,
            note: nextStep.note,
            timestamp: new Date().toISOString(),
          });
        }
      }
    } finally {
      this.isTicking = false;
    }
    return progressed;
  }
}
