import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateMenuMenuItemDto } from './create-menu-menu-item.dto';

describe('CreateMenuMenuItemDto', () => {
  const validationPipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });
  const metadata = {
    type: 'body' as const,
    metatype: CreateMenuMenuItemDto,
    data: undefined,
  };
  const payload = {
    menu_id: '550e8400-e29b-41d4-a716-446655440000',
    menu_item_id: '550e8400-e29b-41d4-a716-446655440001',
  };

  it('accepts the association payload without an explicit order', async () => {
    await expect(validationPipe.transform(payload, metadata)).resolves.toMatchObject(payload);
  });

  it('rejects camelCase menuId instead of the association menu_id field', async () => {
    await expect(
      validationPipe.transform(
        {
          menuId: payload.menu_id,
          menu_item_id: payload.menu_item_id,
        },
        metadata
      )
    ).rejects.toThrow(BadRequestException);
  });
});
