import { Pipe, PipeTransform } from '@angular/core';

const fmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** Indian digit grouping: 1200000 -> "₹12,00,000". */
@Pipe({ name: 'inr' })
export class InrPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return value === null || value === undefined || !Number.isFinite(value) ? '—' : `₹${fmt.format(value)}`;
  }
}
