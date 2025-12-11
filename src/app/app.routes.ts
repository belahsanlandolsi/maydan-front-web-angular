import { Routes } from '@angular/router';
import { LoginComponent } from './components/login/login.component';
import { RegisterComponentComponent } from './components/register-component/register-component.component';
import { ForgetPasswordComponent } from './components/forget-password/forget-password.component';
import { HomeComponent } from './components/home/home.component';
import { ProjectlistComponent } from './components/projectlist/projectlist.component';
import { UpdateprofileComponent } from './components/updateprofile/updateprofile.component';
import { CreatenoteComponent } from './components/createnote/createnote.component';
import { OrganisationlistComponent } from './components/organisationlist/organisationlist.component';
import { AuthGuard } from './guards/auth.guard';
import { ProjectListperuserComponent } from './components/project-listperuser/project-listperuser.component';
import { ResetpasswordComponent } from './components/resetpassword/resetpassword.component';
import { ProjectNotesComponent } from './components/project-notes/project-notes.component';
import { PreviousNotesComponent } from './components/previous-notes/previous-notes.component';
import { ProjectOverviewComponent } from './components/project-overview/project-overview.component';
import { ProjectCommentsComponent } from './components/project-comments/project-comments.component';
import { DashboardadminComponent } from './components/dashboardadmin/dashboardadmin.component';
import { ReportdetailsComponent } from './components/reportdetails/reportdetails.component';

export const routes: Routes = [
  {path:'',component:LoginComponent, canActivate: [AuthGuard]} ,
  {path:'register', component:RegisterComponentComponent, canActivate: [AuthGuard]},
  {path:'forgetpassword',component:ForgetPasswordComponent, canActivate: [AuthGuard]},
  {path:'resetpassword',component:ResetpasswordComponent, canActivate: [AuthGuard]},
  {path:'home', component:HomeComponent,canActivate: [AuthGuard] ,children:[
    {path:'ListeMyOrganazation',component:ProjectlistComponent},
    {path:'updateprofile',component:UpdateprofileComponent},
    {path:'organisationlist',component:OrganisationlistComponent},
    { path: 'projectlist', component: ProjectListperuserComponent },
    {path:'dashboard',component:DashboardadminComponent} ,
    { path: 'reports/:id', component: ReportdetailsComponent },
    {
      path: 'project-notes/:projectId',
      component: ProjectNotesComponent,
      children: [
        { path: '', redirectTo: 'overview', pathMatch: 'full' },
        { path: 'overview', component: ProjectOverviewComponent },
        { path: 'create', component: CreatenoteComponent } ,
        { path: 'previous', component: PreviousNotesComponent } ,
        { path: 'comments', component: ProjectCommentsComponent },
        
      ]
    }


  ]}
];
