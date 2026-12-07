// Types shared between server and client for the storefront catalog.
export type StoreProduct = {
  id: string;
  slug: string;
  name: string;
  description: string;
  image: string;
  subtype?: string;
  categoryId: string;
  categoryName: string;
  priceCents: number | null;
  availableQty: number;
  /** true when it can be bought online: priced, enabled and in stock */
  purchasable: boolean;
};

export type StoreCategory = {
  id: string;
  number: string;
  name: string;
  shortName: string;
  heading: string;
  description: string;
  image: string;
  products: StoreProduct[];
};
