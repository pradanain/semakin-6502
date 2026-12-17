import { Role } from '@shared/constants/roles.constants';

export interface AuthRequestUser {
  userId: string;
  roles: Role[];
}
