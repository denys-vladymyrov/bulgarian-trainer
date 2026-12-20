import { Routes } from '@angular/router';
import { Home } from './pages/home/home';
import { Learn } from './pages/learn/learn';
import { SettingsPage } from './pages/settings/settings';
import { Verbs } from './pages/verbs/verbs';

export const routes: Routes = [
  { path: '', component: Home, title: 'Болгарский тренажёр' },
  { path: 'learn', component: Learn, title: 'Тренировка', runGuardsAndResolvers: 'always' },
  { path: 'verbs', component: Verbs, title: 'Глаголы' },
  { path: 'settings', component: SettingsPage, title: 'Настройки' },
  { path: '**', redirectTo: '' },
];
