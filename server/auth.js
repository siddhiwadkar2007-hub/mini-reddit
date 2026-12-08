/**
 * auth.js - Password Hashing and Role-Based Authentication Helpers
 * Uses Node.js built-in 'crypto' module (no external dependencies required).
 */

const crypto = require('crypto');

// Secret key used to sign login tokens
const TOKEN_SECRET = 'mini-reddit-ds-college-project-secret-2026';

/**
 * Hashes a plain-text password using a random salt and SHA-256 (PBKDF2).
 * Returns a string in the format "salt:hash".
 */
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(String(password), salt, 1000, 32, 'sha256').toString('hex');
    return salt + ':' + hash;
}

/**
 * Verifies a plain-text password against a stored "salt:hash" string.
 */
function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.includes(':')) {
        return false;
    }
    const parts = storedHash.split(':');
    const salt = parts[0];
    const originalHash = parts[1];
    const newHash = crypto.pbkdf2Sync(String(password), salt, 1000, 32, 'sha256').toString('hex');
    return newHash === originalHash;
}

/**
 * Creates a simple signed token containing user id, username, and role.
 */
function createToken(user) {
    const payloadObj = {
        id: user.id,
        username: user.username,
        role: user.role,
        issuedAt: Date.now()
    };
    const payloadBase64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
    const signature = crypto
        .createHmac('sha256', TOKEN_SECRET)
        .update(payloadBase64)
        .digest('base64url');

    return payloadBase64 + '.' + signature;
}

/**
 * Verifies a token and returns the decoded user payload, or null if invalid.
 */
function verifyToken(token) {
    if (!token || typeof token !== 'string' || !token.includes('.')) {
        return null;
    }
    const parts = token.split('.');
    const payloadBase64 = parts[0];
    const signature = parts[1];

    const expectedSig = crypto
        .createHmac('sha256', TOKEN_SECRET)
        .update(payloadBase64)
        .digest('base64url');

    if (signature !== expectedSig) {
        return null;
    }

    try {
        const jsonString = Buffer.from(payloadBase64, 'base64url').toString('utf8');
        return JSON.parse(jsonString);
    } catch (err) {
        return null;
    }
}

/**
 * Extracts token from "Authorization: Bearer <token>" header.
 */
function getTokenFromRequest(req) {
    const authHeader = req.headers['authorization'];
    if (!authHeader) {
        return null;
    }
    if (authHeader.startsWith('Bearer ')) {
        return authHeader.slice(7).trim();
    }
    return authHeader.trim();
}

/**
 * Middleware factory: Checks if request has a valid logged-in user (and user is active in DB).
 */
function createAuthMiddleware(dbGet) {
    async function requireAuth(req, res, next) {
        const token = getTokenFromRequest(req);
        const decoded = verifyToken(token);

        if (!decoded) {
            return res.status(401).json({ error: 'Please log in to continue.' });
        }

        try {
            const user = await dbGet(
                'SELECT id, username, email, role, is_active FROM users WHERE id = ?',
                [decoded.id]
            );
            if (!user) {
                return res.status(401).json({ error: 'User account not found.' });
            }
            if (user.is_active === 0) {
                return res.status(403).json({ error: 'Your account has been deactivated by an administrator.' });
            }

            req.user = user;
            next();
        } catch (err) {
            return res.status(500).json({ error: 'Authentication check failed.' });
        }
    }

    function requireAdmin(req, res, next) {
        requireAuth(req, res, () => {
            if (req.user.role !== 'admin') {
                return res.status(403).json({ error: 'Access denied. Admin privileges required.' });
            }
            next();
        });
    }

    return { requireAuth, requireAdmin };
}

module.exports = {
    hashPassword,
    verifyPassword,
    createToken,
    verifyToken,
    createAuthMiddleware
};
