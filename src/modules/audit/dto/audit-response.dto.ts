import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AuditResponseDto {
  @ApiProperty({ example: '4102' })
  id!: string;

  @ApiPropertyOptional({ example: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b' })
  userId?: string;

  @ApiProperty({ type: String, nullable: true })
  user_email!: string | null;

  @ApiProperty({ example: 'IAM' })
  moduleName?: string;

  @ApiProperty({ example: 'user_roles' })
  entityName?: string;

  @ApiPropertyOptional({ example: '9bf51a27-180b-4f91-93ba-08623b0470af' })
  recordId?: string;

  @ApiProperty({ example: 'ASSIGN_ROLE' })
  action?: string;

  @ApiPropertyOptional({ type: Object, example: { active: false } })
  oldValues?: object;

  @ApiPropertyOptional({ type: Object, example: { active: true } })
  newValues?: object;

  @ApiPropertyOptional({ example: '192.0.2.10' })
  ip?: string;

  @ApiProperty({ example: '2026-11-30T16:00:00.000Z' })
  createdAt?: Date;

  @ApiProperty({ example: '30aa6643-de90-4dee-845c-687a31dc781f' })
  applicationId?: string;

  @ApiProperty({ example: true })
  success?: boolean;
}
