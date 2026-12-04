import {NgModule} from "@angular/core";
import {CalendarComponent} from "./calendar/calendar.component";
import {CommonModule, DatePipe, NgForOf, NgIf} from "@angular/common";
import { RubricMenuComponent } from './rubric-menu/rubric-menu.component';
import {AccordionComponent} from "./accordion/accordion.component";
import {FormsModule} from "@angular/forms";
import {BreadcrumbModule} from "primeng/breadcrumb";
import { ShowFotoComponent } from './modals/galereya/show-foto/show-foto.component';
import {CarouselModule} from "primeng/carousel";
import {TagModule} from "primeng/tag";
import {ButtonModule} from "primeng/button";
import { AlbumsShowComponent } from './albums-show/albums-show.component';
import { AvatarCroppedComponent } from './avatar-cropped/avatar-cropped.component';
import {ImageCropperModule} from "ngx-image-cropper";
import { ChangeAvatarUAComponent } from './modals/change-avatar-ua/change-avatar-ua.component';
import {SafePipe} from "../pipe/pipeSafe";
import { DelfotoComponent } from './modals/delfoto/delfoto.component';
import { ConfirmWithoutTimeComponent } from './accordion/modals/confirm-without-time/confirm-without-time.component';
import { SelectAddressComponent } from "./select-address/select-address.component";
import { AddPostComponent } from "./profile/addPost/addPost.component";
import { CommonLentaComponent } from "./profile/commonLenta/commonLenta.component";
import { ContestParticipationComponent } from './profile/commonLenta/contest-participation.component';
import { CreateAccordionComponent } from './accordion/create-accordion/create-accordion.component';
import { MyYComponentComponent } from './maps/my-ycomponent/my-ycomponent.component';
import { YMapComponent, YMapDefaultFeaturesLayerDirective, YMapDefaultMarkerDirective, YMapDefaultSchemeLayerDirective, YMapFeatureDirective, YMapMarkerDirective } from "angular-yandex-maps-v3";
import { LoaderOnWavesComponent } from './loader-on-waves/loader-on-waves.component';
import { InstallBannerComponent } from './banner/install-banner/install-banner.component';
import { CardDetailModalComponent } from './modals/card-detail-modal/card-detail-modal.component';
import { MediaFeedViewportComponent } from './modals/card-detail-modal/media-feed-viewport.component';
import { MediaCommentComposerComponent } from './modals/card-detail-modal/media-comment-composer.component';
import { HomeFeedInteractionsComponent } from '../pages/home/home-feed-interactions.component';
import { VideoPlayerComponent } from './video-player/video-player.component';
// Эти четыре лежат в папке baedit, но используются и на публичных страницах:
// app-rubric — в pages/main-menu и search/extsearch, app-modal и app-modalalbum —
// в components/phone/album-phone, app-category-tree — внутри app-rubric.
// Поэтому они объявлены здесь (жадный общий модуль), а не в ленивом BaEditModule.
import { ModalComponent } from '../baedit/components/uslugi/modal/modal.component';
import { ModalAlbumComponent } from '../baedit/profilebisacc/modalalbum/modalalbum.component';
import { RubricComponent } from '../baedit/components/rubric/rubric.component';
import { CategoryTreeComponent } from './category-tree/category-tree.component';
// Лента открывается и с публичного профиля (':id/lenta'), и из profilebisacc,
// поэтому объявлена в жадном общем модуле, а не в ленивом BaEditModule.
import { LentaComponent } from './profile/lenta/lenta.component';
import { CityAutocompleteComponent } from './city-autocomplete/city-autocomplete.component';
import { RouterModule } from '@angular/router';


@NgModule({
  declarations: [
    CalendarComponent,
    RubricMenuComponent,
    AccordionComponent,
    ShowFotoComponent,
    AlbumsShowComponent,
    AvatarCroppedComponent,
    ChangeAvatarUAComponent,
      SafePipe,
      DelfotoComponent,
      ConfirmWithoutTimeComponent,
      SelectAddressComponent,
      AddPostComponent,
      CommonLentaComponent,
      CreateAccordionComponent,
      MyYComponentComponent,
      LoaderOnWavesComponent,
      InstallBannerComponent,
      CardDetailModalComponent,
      VideoPlayerComponent,
      ModalComponent,
      ModalAlbumComponent,
      RubricComponent,
      CategoryTreeComponent,
      LentaComponent,
      CityAutocompleteComponent],
  imports: [
    RouterModule,
    YMapComponent, YMapDefaultSchemeLayerDirective, YMapMarkerDirective, YMapFeatureDirective, YMapDefaultMarkerDirective,
    YMapDefaultFeaturesLayerDirective,
    DatePipe,
    NgForOf,
    DatePipe,
    NgIf,
    FormsModule,
    BreadcrumbModule,
    CarouselModule,
    TagModule,
    ButtonModule,
    ImageCropperModule,
    CommonModule,
    ContestParticipationComponent,
    MediaFeedViewportComponent,
    MediaCommentComposerComponent,
    HomeFeedInteractionsComponent],
    exports: [
        CalendarComponent,
        RubricMenuComponent,
        AccordionComponent,
        AlbumsShowComponent,
        AvatarCroppedComponent,
        SelectAddressComponent,
        AddPostComponent,
        CommonLentaComponent,
        MyYComponentComponent,
        LoaderOnWavesComponent,
        InstallBannerComponent,
        VideoPlayerComponent,
        SafePipe,
        ModalComponent,
        ModalAlbumComponent,
        RubricComponent,
        CategoryTreeComponent,
        LentaComponent,
        CityAutocompleteComponent]
})

export class CommonComponentsModule {}
