import jwt from 'jsonwebtoken';
import { Config } from '../config';

export interface UserInfo {
  id: string;
  name: string;
  email: string;
  role: string;
}

export class AuthManager {
  private config: Config;

  constructor(config: Config) {
    this.config = config;
  }

  verifyToken(token: string): UserInfo | null {
    try {
      const decoded = jwt.verify(token, this.config.jwtSecret) as { sub: string; name: string; email: string; role: string };
      return {
        id: decoded.sub,
        name: decoded.name,
        email: decoded.email,
        role: decoded.role,
      };
    } catch {
      return null;
    }
  }

  generateToken(user: UserInfo): string {
    return jwt.sign(
      { sub: user.id, name: user.name, email: user.email, role: user.role },
      this.config.jwtSecret,
      { expiresIn: '24h' }
    );
  }
}
