export interface AddressResult {
    street: string;
    city: string;
    municipality: string;
    province: string;
    longitude?: number;
    latitude?: number;
    success: boolean;
}

export interface IAddressProvider {
    lookup(postcode: string, houseNumber: string, apiKey: string): Promise<AddressResult>;
}
