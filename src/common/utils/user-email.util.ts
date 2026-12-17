import { EntityManager, In } from 'typeorm';
import { UserProfile } from '../../modules/users/entities/user-profile.entity';

export async function addUserEmails<T>(
  items: T[],
  manager: EntityManager,
  getUserId: (item: T) => string | null | undefined
): Promise<Array<T & { user_email: string | null }>> {
  const ids = [...new Set(items.map(getUserId).filter((id): id is string => !!id))];
  const profiles = ids.length
    ? await manager.getRepository(UserProfile).find({
        select: { id: true, email: true },
        where: { id: In(ids) },
      })
    : [];
  const emails = new Map(profiles.map((profile) => [profile.id, profile.email]));
  return items.map((item) => ({
    ...item,
    user_email: emails.get(getUserId(item) ?? '') ?? null,
  }));
}
