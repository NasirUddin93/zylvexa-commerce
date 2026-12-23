import { Injectable } from '@nestjs/common';
import { type CustomerAddress } from '@prisma/client';
import { type CustomerAddressDto } from '@zylvexa/contracts';
import { type CustomerContext } from '../../common/context/customer-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import { toAddress } from './customer.mapper';
import { type AddressInputDto } from './dto/customer.dto';

const MAX_ADDRESSES = 20;

const toDto = (a: CustomerAddress): CustomerAddressDto => ({ id: a.id, ...toAddress(a) });

/** A customer's address book. Orders copy the address, so editing it never changes an order. */
@Injectable()
export class CustomerAddressesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Most recently edited first. */
  async list({ tenantId, customerId }: CustomerContext): Promise<CustomerAddressDto[]> {
    const rows = await this.prisma.customerAddress.findMany({
      where: { tenantId, customerId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toDto);
  }

  async create(customer: CustomerContext, dto: AddressInputDto): Promise<CustomerAddressDto> {
    const { tenantId, customerId } = customer;
    if (
      (await this.prisma.customerAddress.count({ where: { tenantId, customerId } })) >=
      MAX_ADDRESSES
    ) {
      throw AppException.badRequest(`You can save up to ${MAX_ADDRESSES} addresses`);
    }
    return toDto(
      await this.prisma.customerAddress.create({
        data: { ...toAddress(dto), tenantId, customerId },
      }),
    );
  }

  async replace(
    customer: CustomerContext,
    id: string,
    dto: AddressInputDto,
  ): Promise<CustomerAddressDto> {
    await this.assertOwn(customer, id);
    return toDto(await this.prisma.customerAddress.update({ where: { id }, data: toAddress(dto) }));
  }

  async remove(customer: CustomerContext, id: string): Promise<void> {
    await this.assertOwn(customer, id);
    await this.prisma.customerAddress.delete({ where: { id } });
  }

  private async assertOwn({ tenantId, customerId }: CustomerContext, id: string): Promise<void> {
    const own = await this.prisma.customerAddress.count({ where: { id, tenantId, customerId } });
    if (own === 0) throw AppException.notFound('Address');
  }
}
