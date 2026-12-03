import { Module } from '@nestjs/common';
import { OnboardingModule } from '../onboarding/onboarding.module.js';
import { CareersController, RecruitingController } from './recruiting.controller.js';
import { RecruitingService } from './recruiting.service.js';

@Module({ imports: [OnboardingModule], controllers: [RecruitingController, CareersController], providers: [RecruitingService] })
export class RecruitingModule {}
