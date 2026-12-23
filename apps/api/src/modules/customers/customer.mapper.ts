import { type Customer } from '@prisma/client';
import { type AddressDto, type CustomerDto } from '@zylvexa/contracts';
import { type AddressInputDto } from './dto/customer.dto';

export function toCustomerDto(c: Customer): CustomerDto {
  return {
    id: c.id,
    email: c.email,
    name: c.name,
    phone: c.phone,
    status: c.status,
    createdAt: c.createdAt.toISOString(),
  };
}

/** Address columns only, shared by the address book and orders. Omitted fields become null. */
export function toAddress(a: AddressInputDto | AddressDto): AddressDto {
  return {
    recipientName: a.recipientName,
    phone: a.phone,
    line1: a.line1,
    line2: a.line2 ?? null,
    city: a.city,
    region: a.region ?? null,
    postalCode: a.postalCode ?? null,
    countryCode: a.countryCode,
  };
}
