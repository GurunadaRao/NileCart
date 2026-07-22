export class User {
  constructor(
    public readonly id: string,
    public readonly email: string,
    public readonly passwordHash: string,
    public readonly role: 'customer' | 'admin',
    public readonly createdAt: Date
  ) {}
}
