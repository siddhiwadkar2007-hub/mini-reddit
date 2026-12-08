/**
 * stack.js - Custom Stack Implementation (LIFO - Last-In, First-Out)
 *
 * Feature from Technical Paper: Navigation and Action History
 * Mapping:
 *   - Records page views and user actions in LIFO order.
 *   - Back / Undo pops the most recent state from the TOP of the stack.
 *
 * Time Complexity:
 *   - Push: O(1)
 *   - Pop: O(1)
 *   - Peek: O(1)
 *   - Space Complexity: O(s) where s is the stored history size
 */

class Stack {
    constructor() {
        // Array holding stack elements (end of array is TOP)
        this.items = [];
    }

    /**
     * Pushes a navigation state or user action onto the TOP of the stack.
     * Time Complexity: O(1)
     */
    push(item) {
        if (!item) {
            return;
        }
        this.items.push(item);
    }

    /**
     * Removes and returns the most recent state/action from the TOP of the stack.
     * Time Complexity: O(1)
     */
    pop() {
        if (this.isEmpty()) {
            return null;
        }
        return this.items.pop();
    }

    /**
     * Returns the item at the TOP of the stack without removing it.
     * Time Complexity: O(1)
     */
    peek() {
        if (this.isEmpty()) {
            return null;
        }
        return this.items[this.items.length - 1];
    }

    /**
     * Checks if the stack is empty.
     */
    isEmpty() {
        return this.items.length === 0;
    }

    /**
     * Returns the number of elements in the stack.
     */
    size() {
        return this.items.length;
    }

    /**
     * Returns elements ordered from BOTTOM to TOP.
     */
    getElements() {
        return this.items.slice();
    }

    /**
     * Returns elements ordered from TOP (most recent) to BOTTOM (oldest).
     */
    getElementsTopToBottom() {
        const reversed = [];
        for (let i = this.items.length - 1; i >= 0; i--) {
            reversed.push(this.items[i]);
        }
        return reversed;
    }

    /**
     * Clears the stack.
     */
    clear() {
        this.items = [];
    }
}

// Allow usage in both Node.js (server) and Browser (frontend)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Stack;
} else if (typeof window !== 'undefined') {
    window.Stack = Stack;
}
