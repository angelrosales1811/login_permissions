import { validate } from 'class-validator';
import { CreateRoleDto } from './create-role.dto';

describe('CreateRoleDto', () => {
  it('requires a valid UUID for applicationId', async () => {
    const dto = Object.assign(new CreateRoleDto(), {
      applicationId: 'not-a-uuid',
      internal_name: 'IAM_ADMIN',
      external_name: 'Administrador',
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toContain('applicationId');
  });
});
