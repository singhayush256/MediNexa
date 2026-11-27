import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Request,
} from '@nestjs/common';
import { PaymentService, CreateOrderDto, VerifyPaymentDto, RefundPaymentDto } from './payment.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RoleCode } from '@medinexa/types';

@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post('create-order')
  @HttpCode(HttpStatus.OK)
  async createOrder(@Body() dto: CreateOrderDto, @Request() req: any) {
    return this.paymentService.createOrder(dto, req.user);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verifyPayment(@Body() dto: VerifyPaymentDto, @Request() req: any) {
    return this.paymentService.verifyPayment(dto, req.user);
  }

  @Post('simulate')
  @HttpCode(HttpStatus.OK)
  async simulatePayment(@Body() dto: VerifyPaymentDto, @Request() req: any) {
    return this.paymentService.simulatePayment(dto, req.user);
  }

  @Get('history')
  @HttpCode(HttpStatus.OK)
  async getPaymentHistory(
    @Request() req: any,
    @Query('patientId') patientId?: string,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.paymentService.getPaymentHistory(patientId, facilityId, req.user);
  }

  @UseGuards(RolesGuard)
  @Roles(
    RoleCode.HOSPITAL_ADMIN,
    RoleCode.MEDINEXA_ADMIN,
    RoleCode.SUPER_ADMIN,
    RoleCode.BILLING_STAFF,
    RoleCode.RECEPTIONIST,
  )
  @Post('refund')
  @HttpCode(HttpStatus.OK)
  async processRefund(@Body() dto: RefundPaymentDto, @Request() req: any) {
    return this.paymentService.processRefund(dto, req.user);
  }

  @Get('receipt/:invoiceNumber')
  @HttpCode(HttpStatus.OK)
  async getReceipt(@Param('invoiceNumber') invoiceNumber: string, @Request() req: any) {
    return this.paymentService.getReceiptData(invoiceNumber, req.user);
  }
}
