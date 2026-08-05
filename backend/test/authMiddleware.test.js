process.env.JWT_SECRET = 'unit-test-secret';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { requireAuth, requireAdmin } = require('../authMiddleware');

function responseDouble() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('requireAuth rechaza un header Authorization ausente', () => {
  const req = { headers: {} };
  const res = responseDouble();
  let nextCalled = false;

  requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: 'Token de autenticación faltante.' });
  assert.equal(nextCalled, false);
});

test('requireAuth rechaza un header Authorization mal formado', () => {
  const req = { headers: { authorization: 'Basic token' } };
  const res = responseDouble();
  let nextCalled = false;

  requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: 'Token de autenticación faltante.' });
  assert.equal(nextCalled, false);
});

test('requireAuth acepta un token válido y adjunta el usuario', () => {
  const payload = { sub: 'user-1', username: 'ana', role: 'user' };
  const token = jwt.sign(payload, process.env.JWT_SECRET);
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = responseDouble();
  let nextCalled = false;

  requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.deepEqual(req.user, { ...payload, iat: req.user.iat });
  assert.equal(res.statusCode, null);
});

test('requireAuth rechaza un token inválido', () => {
  const req = { headers: { authorization: 'Bearer invalid-token' } };
  const res = responseDouble();
  let nextCalled = false;

  requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: 'Token inválido o expirado.' });
  assert.equal(nextCalled, false);
});

test('requireAdmin permite el acceso a un administrador', () => {
  const req = { user: { role: 'admin' } };
  const res = responseDouble();
  let nextCalled = false;

  requireAdmin(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, null);
});

test('requireAdmin rechaza a un usuario que no es administrador', () => {
  const req = { user: { role: 'user' } };
  const res = responseDouble();
  let nextCalled = false;

  requireAdmin(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 403);
  assert.deepEqual(res.body, { error: 'Requiere rol de administrador.' });
  assert.equal(nextCalled, false);
});
