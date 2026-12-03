import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, Roles, type AuthUser } from '../common/auth-user.js';
import { RecruitingService, CV_MAX_BYTES } from './recruiting.service.js';
import {
  AddEventDto,
  ApplyDto,
  CreateCandidateDto,
  CreateJobDto,
  EstimateDto,
  HireDto,
  ListJobsQuery,
  MoveStageDto,
  OfferDto,
  UpdateJobDto,
} from './recruiting.dto.js';

/** Hiring is run by HR (screens 01-web-hr-egypt-new/01 to 04). */
@Roles('owner', 'hr')
@Controller('recruiting')
export class RecruitingController {
  constructor(private readonly recruiting: RecruitingService) {}

  @Get('summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.recruiting.summary(user);
  }

  @Get('jobs')
  jobs(@CurrentUser() user: AuthUser, @Query() q: ListJobsQuery) {
    return this.recruiting.listJobs(user, q);
  }

  @Post('jobs')
  createJob(@CurrentUser() user: AuthUser, @Body() dto: CreateJobDto) {
    return this.recruiting.createJob(user, dto);
  }

  @Get('jobs/:id')
  job(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.recruiting.getJob(user, id);
  }

  @Patch('jobs/:id')
  updateJob(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateJobDto) {
    return this.recruiting.updateJob(user, id, dto);
  }

  @Get('jobs/:id/candidates')
  candidates(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.recruiting.listCandidates(user, id);
  }

  @Post('jobs/:id/candidates')
  addCandidate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCandidateDto) {
    return this.recruiting.addCandidate(user, id, dto);
  }

  @Get('candidates/:id')
  candidate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.recruiting.getCandidate(user, id);
  }

  @Get('candidates/:id/cv')
  async cv(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: any) {
    const f = await this.recruiting.cv(user, id);
    res.set({
      'content-type': f.type,
      'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    });
    res.send(f.data);
  }

  @HttpCode(200)
  @Post('candidates/:id/stage')
  stage(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveStageDto) {
    return this.recruiting.moveStage(user, id, dto);
  }

  @Post('candidates/:id/events')
  event(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddEventDto) {
    return this.recruiting.addEvent(user, id, dto);
  }

  @Put('candidates/:id/offer')
  offer(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OfferDto) {
    return this.recruiting.saveOffer(user, id, dto);
  }

  @HttpCode(200)
  @Post('estimate')
  estimate(@CurrentUser() user: AuthUser, @Body() dto: EstimateDto) {
    return this.recruiting.estimate(user, dto);
  }

  @Post('candidates/:id/hire')
  hire(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HireDto) {
    return this.recruiting.hire(user, id, dto);
  }

  @HttpCode(204)
  @Delete('candidates/:id')
  erase(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.recruiting.erase(user, id);
  }
}

/** The company's public careers page (06-website/07-careers). No sign-in. */
@Public()
@Controller('careers')
export class CareersController {
  constructor(private readonly recruiting: RecruitingService) {}

  @Get(':slug')
  page(@Param('slug') slug: string) {
    return this.recruiting.careers(slug);
  }

  @Throttle({ default: { limit: () => Number(process.env.APPLY_RATE_LIMIT ?? 5), ttl: 60_000 } })
  @Post(':slug/jobs/:jobId/apply')
  @UseInterceptors(FileInterceptor('cv', { limits: { fileSize: CV_MAX_BYTES, files: 1, fields: 10 } }))
  apply(
    @Param('slug') slug: string,
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @Body() dto: ApplyDto,
    @UploadedFile() cv: { buffer: Buffer; originalname: string; size: number } | undefined,
  ) {
    return this.recruiting.apply(slug, jobId, dto, cv);
  }
}
