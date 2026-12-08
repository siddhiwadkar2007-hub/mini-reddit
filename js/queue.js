/**
 * queue.js - Custom Queue Implementation (FIFO - First-In, First-Out)
 *
 * Feature from Technical Paper: Messages and Notifications
 * Implementation:
 *   Uses a frontIndex pointer instead of Array.shift() so that both
 *   enqueue() and dequeue() run in O(1) amortized time.
 *
 * Time Complexity:
 *   - Enqueue: O(1) amortized
 *   - Dequeue: O(1) amortized
 *   - Peek: O(1)
 *   - Space Complexity: O(m) where m is the number of active messages/notifications
 */

class Queue {
    constructor() {
        this.items = [];
        this.frontIndex = 0;
    }

    /**
     * Adds a message or notification to the REAR of the queue (FIFO).
     * Time Complexity: O(1) amortized
     */
    enqueue(item) {
        if (!item) {
            return;
        }
        this.items.push(item);
    }

    /**
     * Removes and returns the oldest message/notification from the FRONT of the queue.
     * Uses frontIndex pointer instead of Array.shift() for O(1) amortized performance.
     */
    dequeue() {
        if (this.isEmpty()) {
            return null;
        }

        const frontItem = this.items[this.frontIndex];
        this.items[this.frontIndex] = undefined;
        this.frontIndex++;

        // Reset or compact dead slots when needed
        if (this.frontIndex === this.items.length) {
            this.items = [];
            this.frontIndex = 0;
        } else if (this.frontIndex > 50 && this.frontIndex * 2 >= this.items.length) {
            this.items = this.items.slice(this.frontIndex);
            this.frontIndex = 0;
        }

        return frontItem;
    }

    /**
     * Returns the oldest item at the FRONT of the queue without removing it.
     * Time Complexity: O(1)
     */
    peek() {
        if (this.isEmpty()) {
            return null;
        }
        return this.items[this.frontIndex];
    }

    /**
     * Checks if the queue has no active items.
     */
    isEmpty() {
        return this.frontIndex >= this.items.length;
    }

    /**
     * Returns the number of active items in the queue.
     */
    size() {
        return this.items.length - this.frontIndex;
    }

    /**
     * Returns all active items in FIFO order (oldest first, newest last).
     */
    getElements() {
        if (this.isEmpty()) {
            return [];
        }
        return this.items.slice(this.frontIndex);
    }

    /**
     * Marks a notification inside the queue as read by ID.
     */
    markAsRead(notificationId) {
        const targetId = Number(notificationId);
        for (let i = this.frontIndex; i < this.items.length; i++) {
            if (this.items[i] && Number(this.items[i].id) === targetId) {
                this.items[i].is_read = 1;
                return true;
            }
        }
        return false;
    }

    /**
     * Deletes a specific notification by ID while preserving FIFO order.
     */
    deleteById(notificationId) {
        const targetId = Number(notificationId);
        const remaining = [];
        let found = false;

        for (let i = this.frontIndex; i < this.items.length; i++) {
            if (this.items[i] && Number(this.items[i].id) === targetId) {
                found = true;
            } else if (this.items[i] !== undefined) {
                remaining.push(this.items[i]);
            }
        }

        if (found) {
            this.items = remaining;
            this.frontIndex = 0;
        }
        return found;
    }

    /**
     * Resets the queue to empty.
     */
    clear() {
        this.items = [];
        this.frontIndex = 0;
    }
}

// Allow usage in both Node.js (server) and Browser (frontend)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Queue;
} else if (typeof window !== 'undefined') {
    window.Queue = Queue;
}
