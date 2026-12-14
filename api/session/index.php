<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/_core/bootstrap.php';

require_method('GET');
// Opening the authenticated PHP session refreshes its storage timestamp.
// No trip reads, database writes, or browser storage are needed.
json_response(['userId' => authenticated_user_id()]);
