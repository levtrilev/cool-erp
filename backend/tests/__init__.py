# Makes tests a proper package so pytest derives unique module names
# (tests.test_registration.* vs tests.test_access_control.*) and avoids
# "import file mismatch" on the shared basename test_access_control.