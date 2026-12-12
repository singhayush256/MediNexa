import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Headers,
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
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @UseGuards(JwtAuthGuard)
  @Post('create-order')
  @HttpCode(HttpStatus.OK)
  async createOrder(@Body() dto: CreateOrderDto, @Request() req: any) {
    return this.paymentService.createOrder(dto, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verifyPayment(@Body() dto: VerifyPaymentDto, @Request() req: any) {
    return this.paymentService.verifyPayment(dto, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Post('simulate')
  @HttpCode(HttpStatus.OK)
  async simulatePayment(@Body() dto: VerifyPaymentDto, @Request() req: any) {
    return this.paymentService.simulatePayment(dto, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('history')
  @HttpCode(HttpStatus.OK)
  async getPaymentHistory(
    @Request() req: any,
    @Query('patientId') patientId?: string,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.paymentService.getPaymentHistory(patientId, facilityId, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Post('mark-failed')
  @HttpCode(HttpStatus.OK)
  async markOrderFailed(@Body() dto: { razorpayOrderId: string; reason?: string }, @Request() req: any) {
    return this.paymentService.markOrderFailed(dto, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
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

  @UseGuards(JwtAuthGuard)
  @Get('receipt/:invoiceNumber')
  @HttpCode(HttpStatus.OK)
  async getReceipt(@Param('invoiceNumber') invoiceNumber: string, @Request() req: any) {
    return this.paymentService.getReceiptData(invoiceNumber, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    RoleCode.HOSPITAL_ADMIN,
    RoleCode.MEDINEXA_ADMIN,
    RoleCode.SUPER_ADMIN,
    RoleCode.BILLING_STAFF,
  )
  @Get('reconciliation')
  @HttpCode(HttpStatus.OK)
  async getReconciliation(
    @Request() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.paymentService.getReconciliationReport(facilityId, req.user);
  }

  @Post('webhooks/razorpay')
  @HttpCode(HttpStatus.OK)
  async razorpayWebhook(
    @Body() payload: any,
    @Headers('x-razorpay-signature') razorpaySignature: string,
    @Request() req: any,
  ) {
    return this.paymentService.handleRazorpayWebhook(payload, razorpaySignature, req.rawBody);
  }
}
