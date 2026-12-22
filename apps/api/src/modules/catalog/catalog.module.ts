import { Module } from '@nestjs/common';
import { ProductsController, TaxonomyController } from './catalog.controller';
import { ProductsService } from './products.service';
import { TaxonomyService } from './taxonomy.service';

@Module({
  controllers: [ProductsController, TaxonomyController],
  providers: [ProductsService, TaxonomyService],
  exports: [ProductsService],
})
export class CatalogModule {}
