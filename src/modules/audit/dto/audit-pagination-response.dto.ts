import { ApiProperty } from '@nestjs/swagger';
import { AuditResponseDto } from './audit-response.dto';

export class AuditPaginationResponseDto {
  @ApiProperty({ example: 125 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 50 })
  limit!: number;

  @ApiProperty({ type: [AuditResponseDto] })
  items!: AuditResponseDto[];
}
