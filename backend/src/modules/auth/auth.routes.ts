import { Router } from 'express';
import { validate } from '../../http/validate';
import { registerUser } from './auth.service';
import { registerSchema } from './register.schema';

export const authRouter = Router();

authRouter.post('/register', async (req, res) => {
  const input = validate(registerSchema, req.body);
  const user = await registerUser(input);
  res.status(201).json({ user });
});
