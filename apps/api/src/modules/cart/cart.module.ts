import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';

@Module({
  imports: [CustomersModule],
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}
