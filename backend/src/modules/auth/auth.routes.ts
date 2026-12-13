import { Router } from 'express';
import { validate } from '../../http/validate';
import { loginSchema, registerSchema } from './auth.schemas';
import { loginUser, registerUser } from './auth.service';
import type { AuthSettings } from './auth.settings';

export function createAuthRouter(settings: AuthSettings): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const user = await registerUser(validate(registerSchema, req.body));
    res.status(201).json({ user });
  });

  router.post('/login', async (req, res) => {
    const result = await loginUser(validate(loginSchema, req.body), settings);
    res.json(result);
  });

  return router;
}
