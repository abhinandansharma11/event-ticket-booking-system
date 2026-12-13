const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const ticketPriceFormat = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatEventDateTime = (dateTime: string) => dateTimeFormat.format(new Date(dateTime));
export const formatTicketPrice = (price: number) => ticketPriceFormat.format(price);
