import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { JWT_ALGORITHM, JWT_EXPIRES_IN, resolveJwtSecret } from '../models/auth';
import { ConflictError, UnauthorizedError } from '../models/errors';
import { toSafeUser, type SafeUser } from '../models/user';
import type { UserRepository } from '../repositories/userRepository';
import type { LoginInput, RegisterInput } from '../validators/authValidator';

const BCRYPT_SALT_ROUNDS = 12;

export interface LoginResult {
  token: string;
  user: SafeUser;
}

export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly jwtSecret?: string
  ) {}

  async register(input: RegisterInput): Promise<SafeUser> {
    const existingUser = this.userRepository.findByEmail(input.email);
    if (existingUser) {
      throw new ConflictError('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);
    const createdUser = this.userRepository.create({
      name: input.name,
      email: input.email,
      passwordHash,
      role: 'USER',
    });

    return toSafeUser(createdUser);
  }

  async login(input: LoginInput): Promise<LoginResult> {
    const user = this.userRepository.findByEmail(input.email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const secret = resolveJwtSecret(this.jwtSecret);
    const token = jwt.sign(
      { userId: user.id, role: user.role },
      secret,
      { algorithm: JWT_ALGORITHM, expiresIn: JWT_EXPIRES_IN }
    );

    return {
      token,
      user: toSafeUser(user),
    };
  }
}
