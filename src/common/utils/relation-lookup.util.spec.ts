import { ConflictException, NotFoundException } from '@nestjs/common';
import { findRelationOrThrow } from './relation-lookup.util';

describe('findRelationOrThrow', () => {
  const rows = [
    { id: '1', child_id: 'a', active: true },
    { id: '2', child_id: 'b', active: false },
    { id: '3', child_id: 'c', active: true },
    { id: '4', child_id: 'c', active: true },
  ];
  const load = jest.fn().mockResolvedValue(rows);
  const options = (childId: string) => ({
    load,
    match: (item: (typeof rows)[number]) => item.child_id === childId,
    label: 'Rel',
    ids: `p/${childId}`,
  });

  it('includes inactive relations and returns the match', async () => {
    await expect(findRelationOrThrow(options('b'))).resolves.toEqual(rows[1]);
    expect(load).toHaveBeenCalledWith(expect.objectContaining({ includeInactive: true }));
  });

  it('throws NotFound when there is no match', async () => {
    await expect(findRelationOrThrow(options('z'))).rejects.toThrow(NotFoundException);
  });

  it('throws Conflict when the match is ambiguous', async () => {
    await expect(findRelationOrThrow(options('c'))).rejects.toThrow(ConflictException);
  });
});
