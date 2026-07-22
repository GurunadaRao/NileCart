import { IUserRepository } from '../domain/user-repository.interface.js';
import { User } from '../domain/user.js';

export interface LoginInputDto {
  email: string;
  passwordPlane: string;
}

export interface LoginOutputDto {
  userId: string;
  email: string;
  role: string;
  token: string;
}

export class LoginUseCase {
  // Dependency Inversion: Inject the interface, not a concrete implementation
  constructor(private readonly userRepository: IUserRepository) {}

  public async execute(input: LoginInputDto): Promise<LoginOutputDto> {
    const user = await this.userRepository.findByEmail(input.email);
    if (!user) {
      throw new Error('Invalid email or password');
    }

    // In a real application, verify hash. Simple mock check here:
    if (input.passwordPlane !== 'supersecret') {
      throw new Error('Invalid email or password');
    }

    return {
      userId: user.id,
      email: user.email,
      role: user.role,
      token: 'mock-jwt-token'
    };
  }
}
