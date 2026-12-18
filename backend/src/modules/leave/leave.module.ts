import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApprovalsModule } from '../approvals/approvals.module';
import { AttendanceModule } from '../attendance/attendance.module';
import { Employee } from '../employees/entities/employee.entity';
import { Holiday } from '../holidays/holiday.entity';
import { LeaveController } from './leave.controller';
import { Leave, LeaveAdjustment, LeaveType } from './leave.entities';
import { LeaveService } from './leave.service';
import { LeaveRequestType } from './leave.type';

@Module({
  imports: [TypeOrmModule.forFeature([LeaveType, Leave, LeaveAdjustment, Employee, Holiday]), ApprovalsModule, AttendanceModule],
  controllers: [LeaveController],
  providers: [LeaveService, LeaveRequestType],
})
export class LeaveModule {}
