import { AddressResult, IAddressProvider } from "./IAddressProvider";

type UnknownRecord = Record<string, unknown>;

export class PostcodeApiV2Provider implements IAddressProvider {
    public async lookup(postcode: string, houseNumber: string, apiKey: string): Promise<AddressResult> {
        const compactPostcode = postcode.replace(/\s+/g, "");
        const endpoint = `https://api.postcodeapi.nu/v2/addresses/?postcode=${encodeURIComponent(compactPostcode)}&number=${encodeURIComponent(houseNumber)}`;

        const response = await fetch(endpoint, {
            method: "GET",
            headers: {
                "X-api-key": apiKey
            }
        });

        if (response.status === 404) {
            return this.emptyResult(false);
        }

        if (!response.ok) {
            throw new Error(`Address lookup failed with status ${response.status}`);
        }

        const payload = (await response.json()) as unknown;
        const address = this.extractFirstAddress(payload);

        if (!address) {
            return this.emptyResult(false);
        }

        const [longitude, latitude] = this.extractCoordinates(address);

        return {
            street: this.readString(address, "street"),
            city: this.readLabeledValue(address, "city"),
            municipality: this.readLabeledValue(address, "municipality"),
            province: this.readLabeledValue(address, "province"),
            longitude,
            latitude,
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

    private extractFirstAddress(payload: unknown): UnknownRecord | undefined {
        if (Array.isArray(payload) && payload.length > 0 && this.isRecord(payload[0])) {
            return payload[0] as UnknownRecord;
        }

        if (!this.isRecord(payload)) {
            return undefined;
        }

        const embedded = payload._embedded;
        if (this.isRecord(embedded) && Array.isArray(embedded.addresses) && embedded.addresses.length > 0 && this.isRecord(embedded.addresses[0])) {
            return embedded.addresses[0] as UnknownRecord;
        }

        const addresses = payload.addresses;
        if (Array.isArray(addresses) && addresses.length > 0 && this.isRecord(addresses[0])) {
            return addresses[0] as UnknownRecord;
        }

        return undefined;
    }

    private extractCoordinates(address: UnknownRecord): [number | undefined, number | undefined] {
        const longitude = this.readNumber(address, "longitude") ?? this.readNestedNumber(address, ["location", "longitude"]);
        const latitude = this.readNumber(address, "latitude") ?? this.readNestedNumber(address, ["location", "latitude"]);

        if (longitude !== undefined && latitude !== undefined) {
            return [longitude, latitude];
        }

        const wgs84Coordinates = this.readNestedValue(address, ["geo", "center", "wgs84", "coordinates"]);
        if (Array.isArray(wgs84Coordinates) && wgs84Coordinates.length >= 2) {
            return [this.toNumber(wgs84Coordinates[0]), this.toNumber(wgs84Coordinates[1])];
        }

        const locationCoordinates = this.readNestedValue(address, ["location", "coordinates"]);
        if (Array.isArray(locationCoordinates) && locationCoordinates.length >= 2) {
            return [this.toNumber(locationCoordinates[0]), this.toNumber(locationCoordinates[1])];
        }

        return [undefined, undefined];
    }

    private readLabeledValue(source: UnknownRecord, key: string): string {
        const value = source[key];
        if (typeof value === "string") {
            return value;
        }

        if (this.isRecord(value) && typeof value.label === "string") {
            return value.label;
        }

        return "";
    }

    private readString(source: UnknownRecord, key: string): string {
        const value = source[key];
        return typeof value === "string" ? value : "";
    }

    private readNumber(source: UnknownRecord, key: string): number | undefined {
        return this.toNumber(source[key]);
    }

    private readNestedNumber(source: UnknownRecord, path: string[]): number | undefined {
        return this.toNumber(this.readNestedValue(source, path));
    }

    private readNestedValue(source: UnknownRecord, path: string[]): unknown {
        let cursor: unknown = source;

        for (const segment of path) {
            if (!this.isRecord(cursor)) {
                return undefined;
            }

            cursor = cursor[segment];
        }

        return cursor;
    }

    private toNumber(value: unknown): number | undefined {
        if (typeof value === "number" && Number.isFinite(value)) {
            return value;
        }

        if (typeof value === "string" && value.trim().length > 0) {
            const parsed = Number(value);
            return Number.isFinite(parsed) ? parsed : undefined;
        }

        return undefined;
    }

    private isRecord(value: unknown): value is UnknownRecord {
        return typeof value === "object" && value !== null;
    }
}
