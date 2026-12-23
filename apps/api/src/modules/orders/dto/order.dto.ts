import { Transform, Type } from 'class-transformer';
import { IsIn, IsObject, IsOptional, IsUUID, Matches, ValidateNested } from 'class-validator';
import {
  ORDER_PAYMENT_METHODS,
  ORDER_PAYMENT_STATUSES,
  ORDER_STATUSES,
  type OrderPaymentMethod,
  type OrderPaymentStatus,
  type OrderStatus,
} from '@zylvexa/contracts';
import { IsMoney, IsPhone, IsText } from '../../../common/dto/field.decorators';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { AddressInputDto } from '../../customers/dto/customer.dto';

/** Turns the customer's cart into an order. The cart itself is never sent. */
export class CheckoutDto {
  /** Total shown to the customer. The order is rejected if the cart costs something else now. */
  @IsMoney()
  expectedTotal: string;

  @IsIn(ORDER_PAYMENT_METHODS)
  paymentMethod: OrderPaymentMethod;

  @IsObject()
  @ValidateNested()
  @Type(() => AddressInputDto)
  shippingAddress: AddressInputDto;

  /** Message to the store. */
  @IsOptional()
  @IsText(500)
  note?: string;
}

export class TrackOrderDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z]{1,10}-\d{1,15}$/, { message: 'number must be an order number' })
  number: string;

  /** Phone number of the delivery address. */
  @IsPhone()
  phone: string;
}

/** `search` matches the order number, customer name or delivery phone number. */
export class ListOrdersDto extends PaginationQueryDto {
  @IsOptional() @IsIn(ORDER_STATUSES) status?: OrderStatus;
  @IsOptional() @IsIn(ORDER_PAYMENT_STATUSES) paymentStatus?: OrderPaymentStatus;
  @IsOptional() @IsUUID() customerId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
}

/** Cancelling has its own route. */
const NEXT_STATUSES = [
  'CONFIRMED',
  'PROCESSING',
  'READY_TO_SHIP',
  'SHIPPED',
  'DELIVERED',
  'FAILED',
] as const satisfies readonly OrderStatus[];

export class ChangeOrderStatusDto {
  @IsIn(NEXT_STATUSES)
  status: (typeof NEXT_STATUSES)[number];

  /** Internal note, not shown to the customer. */
  @IsOptional()
  @IsText(500)
  note?: string;
}

export class CancelOrderDto {
  /** Internal note, not shown to the customer. */
  @IsOptional()
  @IsText(500)
  reason?: string;
}

export class RecordOrderPaymentDto {
  /** Receipt or remittance number. */
  @IsOptional()
  @IsText(100)
  reference?: string;
}
