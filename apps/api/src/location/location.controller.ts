import {
  Controller,
  Get,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { LocationIqService } from './locationiq.service';

@Controller('locations')
export class LocationController {
  constructor(private readonly locationIqService: LocationIqService) {}

  @Get('status')
  getStatus() {
    return this.locationIqService.getConfigStatus();
  }

  @Get('hospitals/nearby')
  async getNearbyHospitals(
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
    @Query('radiusKm') radiusKm?: string,
    @Query('bedType') bedType?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLat = Number(lat);
    const parsedLon = Number(lon);
    if (!lat || !lon || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLon)) {
      throw new BadRequestException('Valid numeric query parameters "lat" and "lon" are required.');
    }

    return this.locationIqService.findMergedNearbyHospitals({
      latitude: parsedLat,
      longitude: parsedLon,
      radiusKm: radiusKm ? Number(radiusKm) : 20,
      bedType,
      search,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('search')
  async searchLocations(
    @Query('q') q: string,
    @Query('limit') limit?: string,
    @Query('countrycodes') countrycodes?: string,
  ) {
    return this.locationIqService.searchLocations(
      q,
      limit ? Number(limit) : 8,
      countrycodes,
    );
  }

  @Get('reverse')
  async reverseGeocode(
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
  ) {
    const parsedLat = Number(lat);
    const parsedLon = Number(lon);
    if (!lat || !lon || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLon)) {
      throw new BadRequestException('Valid numeric query parameters "lat" and "lon" are required.');
    }
    return this.locationIqService.reverseGeocode(parsedLat, parsedLon);
  }

  @Get('directions')
  async getDirections(
    @Query('originLat') originLat?: string,
    @Query('originLon') originLon?: string,
    @Query('destinationLat') destinationLat?: string,
    @Query('destinationLon') destinationLon?: string,
    @Query('profile') profile?: 'driving' | 'walking',
  ) {
    const oLat = Number(originLat);
    const oLon = Number(originLon);
    const dLat = Number(destinationLat);
    const dLon = Number(destinationLon);
    if (
      !originLat ||
      !originLon ||
      !destinationLat ||
      !destinationLon ||
      !Number.isFinite(oLat) ||
      !Number.isFinite(oLon) ||
      !Number.isFinite(dLat) ||
      !Number.isFinite(dLon)
    ) {
      throw new BadRequestException(
        'Valid numeric query parameters originLat, originLon, destinationLat, and destinationLon are required.',
      );
    }

    return this.locationIqService.getDirections({
      originLat: oLat,
      originLon: oLon,
      destinationLat: dLat,
      destinationLon: dLon,
      profile: profile === 'walking' ? 'walking' : 'driving',
    });
  }
}

