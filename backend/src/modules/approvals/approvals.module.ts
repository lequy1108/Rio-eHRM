import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Department } from '../departments/entities/department.entity';
import { Employee } from '../employees/entities/employee.entity';
import { EmployeesModule } from '../employees/employees.module';
import { AppRole } from '../roles/role.entity';
import { User } from '../users/entities/user.entity';
import { ApprovalAction, ApprovalDelegation, ApprovalFlow, ApprovalRequest } from './approval.entities';
import { ApprovalTypes } from './approval-types';
import { ApprovalFlowsController, DelegationsController, RequestsController } from './approvals.controller';
import { ApprovalsService } from './approvals.service';
import { ProfileUpdateType } from './profile-update.type';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApprovalRequest, ApprovalAction, ApprovalFlow, ApprovalDelegation, User, AppRole, Employee, Department]),
    EmployeesModule,
  ],
  controllers: [RequestsController, ApprovalFlowsController, DelegationsController],
  providers: [ApprovalTypes, ApprovalsService, ProfileUpdateType],
  exports: [ApprovalTypes, ApprovalsService],
})
export class ApprovalsModule {}
