/**
 * maxHeap.js - Custom Max-Heap / Priority Queue Implementation
 *
 * Feature from Technical Paper: Home Feed and Post Recommendations
 * Formula: Post Priority = Total Likes (upvotes) + Total Comments (comment_count)
 * Tie-breaker: If two posts have the same priority score, the newer post (higher ID) comes first.
 *
 * Time Complexity:
 *   - Insert: O(log n)
 *   - Peek (highest priority post): O(1)
 *   - Extract Max: O(log n)
 *   - Extract Top-K posts: O(K log n)
 *   - Space Complexity: O(n)
 */

class MaxHeap {
    constructor() {
        // Array storing post objects in binary Max-Heap order
        this.heap = [];
    }

    /**
     * Computes priority score = Total Likes + Total Comments.
     */
    calculatePriority(post) {
        const likes = Number(post.upvotes) || 0;
        const comments = Number(post.comment_count) || 0;
        return likes + comments;
    }

    /**
     * Compares two posts:
     * Returns true if postA has strictly higher priority than postB.
     * On equal priority, newer post (larger post.id) wins.
     */
    isHigherPriority(postA, postB) {
        const scoreA = Number(postA.priority_score) || 0;
        const scoreB = Number(postB.priority_score) || 0;

        if (scoreA > scoreB) {
            return true;
        }
        if (scoreA < scoreB) {
            return false;
        }
        return Number(postA.id) > Number(postB.id);
    }

    /**
     * Swaps two positions inside the heap array.
     */
    swap(i, j) {
        const temp = this.heap[i];
        this.heap[i] = this.heap[j];
        this.heap[j] = temp;
    }

    /**
     * Inserts a post into the Max-Heap and restores heap order using heapifyUp().
     * Time Complexity: O(log n)
     */
    insert(post) {
        const copy = { ...post };
        copy.priority_score = this.calculatePriority(copy);

        this.heap.push(copy);
        this.heapifyUp(this.heap.length - 1);
    }

    /**
     * Moves a newly added post up the tree until parent >= child.
     */
    heapifyUp(index) {
        let currentIndex = index;

        while (currentIndex > 0) {
            const parentIndex = Math.floor((currentIndex - 1) / 2);

            if (this.isHigherPriority(this.heap[currentIndex], this.heap[parentIndex])) {
                this.swap(currentIndex, parentIndex);
                currentIndex = parentIndex;
            } else {
                break;
            }
        }
    }

    /**
     * Returns the highest-priority post (root at index 0) without removing it.
     * Time Complexity: O(1)
     */
    peek() {
        if (this.heap.length === 0) {
            return null;
        }
        return this.heap[0];
    }

    /**
     * Removes and returns the highest-priority post from the Max-Heap.
     * Time Complexity: O(log n)
     */
    extractMax() {
        if (this.heap.length === 0) {
            return null;
        }
        if (this.heap.length === 1) {
            return this.heap.pop();
        }

        const maxPost = this.heap[0];
        this.heap[0] = this.heap.pop();
        this.heapifyDown(0);

        return maxPost;
    }

    /**
     * Moves a post down the tree until parent >= both children.
     */
    heapifyDown(index) {
        let currentIndex = index;
        const length = this.heap.length;

        while (true) {
            const leftIndex = 2 * currentIndex + 1;
            const rightIndex = 2 * currentIndex + 2;
            let largestIndex = currentIndex;

            if (leftIndex < length && this.isHigherPriority(this.heap[leftIndex], this.heap[largestIndex])) {
                largestIndex = leftIndex;
            }

            if (rightIndex < length && this.isHigherPriority(this.heap[rightIndex], this.heap[largestIndex])) {
                largestIndex = rightIndex;
            }

            if (largestIndex !== currentIndex) {
                this.swap(currentIndex, largestIndex);
                currentIndex = largestIndex;
            } else {
                break;
            }
        }
    }

    /**
     * Extracts the Top-K highest-priority posts for Post Recommendations.
     * Assigns ranking positions: Priority 1 (highest engagement), Priority 2, Priority 3, etc.
     * Uses a cloned heap so the main feed heap stays intact.
     * Time Complexity: O(K log n)
     */
    extractTopK(k) {
        const clone = new MaxHeap();
        for (let i = 0; i < this.heap.length; i++) {
            clone.heap.push({ ...this.heap[i] });
        }

        const topPosts = [];
        const limit = Math.min(k, clone.heap.length);

        for (let i = 0; i < limit; i++) {
            const item = clone.extractMax();
            if (item) {
                item.engagement_score = this.calculatePriority(item);
                item.priority_rank = i + 1;
                topPosts.push(item);
            }
        }
        return topPosts;
    }

    /**
     * Returns all posts ordered from highest engagement to lowest (Popular Feed),
     * with priority_rank = 1, 2, 3, ... assigned in Max-Heap extraction order.
     */
    getSortedPosts() {
        return this.extractTopK(this.heap.length);
    }

    /**
     * Returns all posts ordered from newest to oldest (New Feed),
     * while preserving each post's Max-Heap priority_rank (1, 2, 3, ...).
     */
    getNewestPosts() {
        const rankedPosts = this.getSortedPosts();
        rankedPosts.sort((a, b) => Number(b.id) - Number(a.id));
        return rankedPosts;
    }

    /**
     * Helper to retrieve posts with priority_rank in either 'popular' or 'new' order.
     */
    getPostsByMode(sortMode) {
        if (sortMode === 'popular') {
            return this.getSortedPosts();
        }
        return this.getNewestPosts();
    }

    /**
     * Finds a post inside the heap by ID.
     */
    searchById(postId) {
        const targetId = Number(postId);
        for (let i = 0; i < this.heap.length; i++) {
            if (Number(this.heap[i].id) === targetId) {
                return this.heap[i];
            }
        }
        return null;
    }

    /**
     * Updates a post's engagement fields (likes/comments), recalculates priority,
     * and rebuilds heap order so the Max-Heap stays valid.
     */
    updatePost(postId, updatedFields) {
        const targetId = Number(postId);
        let foundIndex = -1;

        for (let i = 0; i < this.heap.length; i++) {
            if (Number(this.heap[i].id) === targetId) {
                foundIndex = i;
                break;
            }
        }

        if (foundIndex === -1) {
            return null;
        }

        for (const key in updatedFields) {
            this.heap[foundIndex][key] = updatedFields[key];
        }
        this.heap[foundIndex].priority_score = this.calculatePriority(this.heap[foundIndex]);

        // Re-heapify the updated element (either up or down)
        this.heapifyUp(foundIndex);
        this.heapifyDown(foundIndex);

        return this.searchById(targetId);
    }

    /**
     * Removes a post by ID and restores Max-Heap property.
     */
    removeById(postId) {
        const targetId = Number(postId);
        const remaining = [];
        let removed = false;

        for (let i = 0; i < this.heap.length; i++) {
            if (Number(this.heap[i].id) === targetId) {
                removed = true;
            } else {
                remaining.push(this.heap[i]);
            }
        }

        if (removed) {
            this.heap = [];
            for (let i = 0; i < remaining.length; i++) {
                this.insert(remaining[i]);
            }
        }
        return removed;
    }

    /**
     * Returns raw internal heap array.
     */
    getHeapArray() {
        return this.heap.slice();
    }

    /**
     * Returns number of posts in the Max-Heap.
     */
    size() {
        return this.heap.length;
    }

    /**
     * Checks if heap is empty.
     */
    isEmpty() {
        return this.heap.length === 0;
    }

    /**
     * Clears the heap.
     */
    clear() {
        this.heap = [];
    }
}

// Allow usage in both Node.js (server) and Browser (frontend)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = MaxHeap;
} else if (typeof window !== 'undefined') {
    window.MaxHeap = MaxHeap;
}
