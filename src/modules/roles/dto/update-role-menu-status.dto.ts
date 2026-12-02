import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateRoleMenuStatusDto {
  @ApiProperty({
    example: false,
    description: 'Estado lógico de la relación Role-Menu',
  })
  @IsBoolean()
  active!: boolean;
}
