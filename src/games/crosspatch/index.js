// Crosspatch as a Game Night plugin: the pure rules plus the phone and table views.
import rules from './rules.js';
import { createPhoneView } from './phone.js';
import { createTableView } from './table.js';
import { howTo } from './howto.js';
import '../../core/words/letters.css';
import './crosspatch.css';

export default { ...rules, howTo, createPhoneView, createTableView };
