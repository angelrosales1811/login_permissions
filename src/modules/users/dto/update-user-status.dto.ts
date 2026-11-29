import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateUserStatusDto {
  @ApiProperty({
    description: 'Estado de la cuenta. true = activa; false = desactivada.',
    example: false,
  })
  @IsBoolean()
  status!: boolean;
}
