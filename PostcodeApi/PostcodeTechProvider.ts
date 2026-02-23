import { AddressResult, IAddressProvider } from "./IAddressProvider";

type PostcodeTechResponse = {
    street?: string;
    city?: string;
    municipality?: string;
    province?: string;
    geo?: {
        lat?: number;
        lon?: number;
    };
};

export class PostcodeTechProvider implements IAddressProvider {
    public async lookup(postcode: string, houseNumber: string, apiKey: string): Promise<AddressResult> {
        const compactPostcode = postcode.replace(/\s+/g, "");
        const endpoint = `https://postcode.tech/api/v1/postcode/full?postcode=${encodeURIComponent(compactPostcode)}&number=${encodeURIComponent(houseNumber)}`;

        const response = await fetch(endpoint, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${apiKey}`
            }
        });

        if (response.status === 404) {
            return this.emptyResult(false);
        }

        if (!response.ok) {
            throw new Error(`Address lookup failed with status ${response.status}`);
        }

        const payload = (await response.json()) as PostcodeTechResponse;

        return {
            street: payload.street ?? "",
            city: payload.city ?? "",
            municipality: payload.municipality ?? "",
            province: payload.province ?? "",
            longitude: payload.geo?.lon,
            latitude: payload.geo?.lat,
            success: true
        };
    }

    private emptyResult(success: boolean): AddressResult {
        return {
            street: "",
            city: "",
            municipality: "",
            province: "",
            success
        };
    }
}
