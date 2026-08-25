import { Router } from 'express';
import * as authController from '../controllers/auth.controller';
import { loginSchema } from '../dtos/auth.dto';
import { authenticate } from '../middlewares/authenticate';
import { validate } from '../middlewares/validate';

export const authRouter: Router = Router();

authRouter.post('/login', validate({ body: loginSchema }), authController.login);
authRouter.get('/me', authenticate, authController.me);
