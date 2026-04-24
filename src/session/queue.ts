export default class ContactQueue {
  private pending = new Map<string, string[]>();

  private active = new Set<string>();

  acquire(peerId: string): boolean {
    if (this.active.has(peerId)) {
      return false;
    }

    this.active.add(peerId);
    return true;
  }

  release(peerId: string): void {
    this.active.delete(peerId);
  }

  enqueue(peerId: string, message: string): void {
    const pending = this.pending.get(peerId) ?? [];
    pending.push(message);
    this.pending.set(peerId, pending);
  }

  drain(peerId: string): string {
    const pending = this.pending.get(peerId) ?? [];
    this.pending.delete(peerId);
    return pending.join("\n\n");
  }
}
