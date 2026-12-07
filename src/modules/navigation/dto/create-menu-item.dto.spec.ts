import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateMenuItemDto } from './create-menu-item.dto';
import { UpdateMenuItemDto } from './update-menu-item.dto';

describe('CreateMenuItemDto', () => {
  const validationPipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });
  const metadata = {
    type: 'body' as const,
    metatype: CreateMenuItemDto,
    data: undefined,
  };
  const updateMetadata = { ...metadata, metatype: UpdateMenuItemDto };
  const payload = {
    module_id: 'f5015b9e-41d3-4e06-b900-4d1183eb6ba5',
    internal_name: 'menu_item_portfolio_e_home',
    external_name: 'Inicio',
    route: '/',
    icon: 'home',
    application_id: '4dedef44-9b8f-488d-8c10-f6c296d9025b',
  };

  it('accepts an independent menu item', async () => {
    await expect(validationPipe.transform(payload, metadata)).resolves.toMatchObject(payload);
  });

  it('rejects menu_id from create and update item contracts', async () => {
    const legacyField = { menu_id: 'd1bcb32a-42ba-4ff7-a557-d49ba19f7ca4' };
    await expect(
      validationPipe.transform({ ...payload, ...legacyField }, metadata)
    ).rejects.toThrow(BadRequestException);
    await expect(validationPipe.transform(legacyField, updateMetadata)).rejects.toThrow(
      BadRequestException
    );
  });

  it('continues validating route as a string', async () => {
    await expect(validationPipe.transform({ ...payload, route: 4 }, metadata)).rejects.toThrow(
      BadRequestException
    );
  });
});
