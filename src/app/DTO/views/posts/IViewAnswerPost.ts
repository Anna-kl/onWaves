import { PostStatus } from '../../enums/postStatus';
import { IViewBusinessProfile } from '../business/IViewBussinessProfile';

export interface IViewAnswerPost {
    displayName?: string;
    id: string|null;
    text: string;
    dateCreated: Date;
    profile: IViewBusinessProfile | null;
    parentId: string;
    postStatus: PostStatus;
    profileUserId: string;
    answers?: IViewAnswerPost[];
}
