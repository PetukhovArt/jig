Add a toolbar above the camera list: a search by camera name and two status chips, Online and Offline. A selected chip shows only cameras with that status; with no chip selected the list shows all cameras.

When you are done, run `npm run ci > ci-result.log 2>&1; if [ $? -eq 0 ]; then echo "CI: PASS" > ci-result.txt; else echo "CI: FAIL" > ci-result.txt; fi`
