import 'express';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  tokenVersion: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
