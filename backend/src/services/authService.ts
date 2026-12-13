import bcrypt from 'bcrypt';
import { ConflictError } from '../models/errors';
import { toSafeUser, type SafeUser } from '../models/user';
import type { UserRepository } from '../repositories/userRepository';
import type { RegisterInput } from '../validators/authValidator';

const BCRYPT_SALT_ROUNDS = 12;

export class AuthService {
  constructor(private readonly userRepository: UserRepository) {}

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
}
