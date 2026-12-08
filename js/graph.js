/**
 * graph.js - Custom Graph Implementation using Adjacency List
 *
 * Feature from Technical Paper: User and Community Relationships
 * Mapping:
 *   - Vertices (V): Users (e.g., "siddhi", "mansi") and Communities (e.g., "r/technology")
 *   - Edges (E): Undirected membership connections between Users and Communities
 *
 * Time Complexity:
 *   - Search / connection check: O(V + E) worst case
 *   - Space Complexity: O(V + E)
 */

class Graph {
    constructor() {
        // Adjacency list stored as an object: { vertexName: [neighbor1, neighbor2, ...] }
        this.adjList = {};
    }

    /**
     * Adds a vertex (user or community) to the graph if it does not already exist.
     */
    addVertex(vertex) {
        if (!vertex) {
            return;
        }
        if (!this.adjList[vertex]) {
            this.adjList[vertex] = [];
        }
    }

    /**
     * Adds an undirected edge between vertex1 (user) and vertex2 (community).
     * Prevents duplicate edges. Returns true if added, false if already connected.
     */
    addEdge(vertex1, vertex2) {
        if (!vertex1 || !vertex2) {
            return false;
        }

        // Ensure both vertices exist
        this.addVertex(vertex1);
        this.addVertex(vertex2);

        // Prevent duplicate edge
        if (this.hasEdge(vertex1, vertex2)) {
            return false;
        }

        this.adjList[vertex1].push(vertex2);
        this.adjList[vertex2].push(vertex1);
        return true;
    }

    /**
     * Removes the undirected edge between vertex1 and vertex2.
     */
    removeEdge(vertex1, vertex2) {
        if (!this.adjList[vertex1] || !this.adjList[vertex2]) {
            return false;
        }

        const updated1 = [];
        for (let i = 0; i < this.adjList[vertex1].length; i++) {
            if (this.adjList[vertex1][i] !== vertex2) {
                updated1.push(this.adjList[vertex1][i]);
            }
        }
        this.adjList[vertex1] = updated1;

        const updated2 = [];
        for (let i = 0; i < this.adjList[vertex2].length; i++) {
            if (this.adjList[vertex2][i] !== vertex1) {
                updated2.push(this.adjList[vertex2][i]);
            }
        }
        this.adjList[vertex2] = updated2;

        return true;
    }

    /**
     * Checks whether a connection (edge) exists between vertex1 and vertex2.
     */
    hasEdge(vertex1, vertex2) {
        const neighbors = this.adjList[vertex1];
        if (!neighbors) {
            return false;
        }
        for (let i = 0; i < neighbors.length; i++) {
            if (neighbors[i] === vertex2) {
                return true;
            }
        }
        return false;
    }

    /**
     * Returns all connected neighbors for a given vertex.
     */
    getNeighbors(vertex) {
        if (!this.adjList[vertex]) {
            return [];
        }
        return this.adjList[vertex].slice();
    }

    /**
     * Returns the degree (number of connections) of a vertex.
     */
    getDegree(vertex) {
        if (!this.adjList[vertex]) {
            return 0;
        }
        return this.adjList[vertex].length;
    }

    /**
     * Returns a copy of the entire Adjacency List object.
     */
    getAdjacencyList() {
        const copy = {};
        for (const vertex in this.adjList) {
            copy[vertex] = this.adjList[vertex].slice();
        }
        return copy;
    }

    /**
     * Calculates total vertices (V) and total undirected edges (E).
     */
    getStats() {
        let verticesCount = 0;
        let degreeSum = 0;

        for (const vertex in this.adjList) {
            verticesCount++;
            degreeSum += this.adjList[vertex].length;
        }

        return {
            verticesCount: verticesCount,
            edgesCount: Math.floor(degreeSum / 2)
        };
    }

    /**
     * Clears the graph.
     */
    clear() {
        this.adjList = {};
    }
}

// Allow usage in both Node.js (server) and Browser (frontend)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Graph;
} else if (typeof window !== 'undefined') {
    window.Graph = Graph;
}
