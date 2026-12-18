import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApprovalsModule } from '../approvals/approvals.module';
import { Department } from '../departments/entities/department.entity';
import { Employee } from '../employees/entities/employee.entity';
import { Holiday } from '../holidays/holiday.entity';
import { Leave, LeaveType } from '../leave/leave.entities';
import { AttendanceController } from './attendance.controller';
import { AttendanceDay, AttendanceLog, AttendancePeriod, Shift, ShiftAssignment } from './attendance.entities';
import { AttendanceService } from './attendance.service';
import { AttendanceExplainType } from './explain.type';
import { ShiftAssignmentsController, ShiftsController, ShiftsService } from './shifts';

@Module({
  imports: [
    TypeOrmModule.forFeature([Shift, ShiftAssignment, AttendanceLog, AttendanceDay, AttendancePeriod, Employee, Department, Holiday, Leave, LeaveType]),
    ApprovalsModule,
  ],
  controllers: [AttendanceController, ShiftsController, ShiftAssignmentsController],
  providers: [ShiftsService, AttendanceService, AttendanceExplainType],
  exports: [AttendanceService, ShiftsService],
})
export class AttendanceModule {}
