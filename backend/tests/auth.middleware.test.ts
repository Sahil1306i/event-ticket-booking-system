import express, { type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createAuthenticateMiddleware } from '../src/middleware/authMiddleware';
import { errorHandler } from '../src/middleware/errorHandler';
import { authorizeRoles } from '../src/middleware/roleMiddleware';

const TEST_SECRET = 'test-secret-for-middleware-verification';

function createTestServer() {
  const app = express();
  app.use(express.json());

  const authenticate = createAuthenticateMiddleware(TEST_SECRET);

  app.get('/protected', authenticate, (req: Request, res: Response) => {
    res.status(200).json({
      success: true,
      data: { user: req.user },
    });
  });

  app.post(
    '/admin-only',
    authenticate,
    authorizeRoles('ADMIN'),
    (req: Request, res: Response) => {
      res.status(200).json({
        success: true,
        data: { user: req.user },
      });
    }
  );

  app.use(errorHandler);
  return app;
}

describe('Authentication and authorization middleware', () => {
  it('rejects requests with missing Authorization header with HTTP 401', async () => {
    const app = createTestServer();
    const response = await request(app).get('/protected');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: expect.any(String),
    });
  });

  it('rejects requests with malformed Authorization header with HTTP 401', async () => {
    const app = createTestServer();

    const basicAuth = await request(app)
      .get('/protected')
      .set('Authorization', 'Basic dXNlcjpwYXNz');
    expect(basicAuth.status).toBe(401);

    const missingToken = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer   ');
    expect(missingToken.status).toBe(401);

    const malformedJwt = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer not-a-jwt');
    expect(malformedJwt.status).toBe(401);
  });

  it('rejects tokens signed with a different secret with HTTP 401', async () => {
    const app = createTestServer();
    const invalidToken = jwt.sign({ userId: 1, role: 'USER' }, 'wrong-secret', {
      algorithm: 'HS256',
      expiresIn: '1h',
    });

    const response = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${invalidToken}`);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it('rejects unsigned tokens using alg=none with HTTP 401', async () => {
    const app = createTestServer();
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ userId: 1, role: 'ADMIN' })).toString('base64url');
    const unsignedToken = `${header}.${payload}.`;

    const response = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${unsignedToken}`);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it('rejects expired tokens with HTTP 401', async () => {
    const app = createTestServer();
    const expiredToken = jwt.sign({ userId: 1, role: 'USER' }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: -10,
    });

    const response = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it('rejects tokens with invalid claims with HTTP 401', async () => {
    const app = createTestServer();
    const badClaimsToken = jwt.sign({ userId: 1, role: 'SUPERADMIN' }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });

    const response = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${badClaimsToken}`);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it('allows valid authenticated requests and attaches typed user info to req.user', async () => {
    const app = createTestServer();
    const token = jwt.sign({ userId: 42, role: 'USER' }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: '24h',
    });

    const response = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        user: { id: 42, role: 'USER' },
      },
    });
  });

  it('rejects a normal USER accessing an ADMIN-only resource with HTTP 403', async () => {
    const app = createTestServer();
    const userToken = jwt.sign({ userId: 7, role: 'USER' }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: '24h',
    });

    const response = await request(app)
      .post('/admin-only')
      .set('Authorization', `Bearer ${userToken}`)
      .set('x-user-role', 'ADMIN')
      .send({ role: 'ADMIN' });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      success: false,
      message: expect.any(String),
    });
  });

  it('allows an ADMIN user to access an ADMIN-only resource', async () => {
    const app = createTestServer();
    const adminToken = jwt.sign({ userId: 1, role: 'ADMIN' }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: '24h',
    });

    const response = await request(app)
      .post('/admin-only')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        user: { id: 1, role: 'ADMIN' },
      },
    });
  });

  it('uses the persisted database role when findUserById is provided', async () => {
    const app = express();
    app.use(express.json());
    const authenticate = createAuthenticateMiddleware(TEST_SECRET, (userId) =>
      userId === 5 ? { id: 5, role: 'USER' } : null
    );
    app.post('/admin-only', authenticate, authorizeRoles('ADMIN'), (req: Request, res: Response) => {
      res.status(200).json({ success: true, data: { user: req.user } });
    });
    app.use(errorHandler);

    const staleAdminToken = jwt.sign({ userId: 5, role: 'ADMIN' }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: '24h',
    });

    const downgradedResponse = await request(app)
      .post('/admin-only')
      .set('Authorization', `Bearer ${staleAdminToken}`);
    expect(downgradedResponse.status).toBe(403);

    const deletedToken = jwt.sign({ userId: 99, role: 'ADMIN' }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: '24h',
    });
    const missingResponse = await request(app)
      .post('/admin-only')
      .set('Authorization', `Bearer ${deletedToken}`);
    expect(missingResponse.status).toBe(401);
  });
});
